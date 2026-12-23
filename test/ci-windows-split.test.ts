import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';
import { stepScript } from './workflow-step-script.js';

const CI = readRepoFile('.github/workflows/ci.yml');
const NODE_VERSIONS = ['22.14', '24', '26'];

type Job = Record<string, string>;

const testJob = CI.slice(CI.indexOf('\n  test:'))
  .split('\n')
  .filter((l) => !/^\s*#/.test(l))
  .join('\n');
const steps = testJob
  .slice(testJob.indexOf('    steps:'))
  .split(/\n(?=      - )/)
  .slice(1);
const testStep = () => steps.findIndex((s) => /run: .*--shard/.test(s));
const gitStep = () => steps.findIndex((s) => s.includes('git --exec-path'));

/** The jobs GitHub starts: every combination of the matrix lists, minus the `exclude` entries. */
function jobs(): Job[] {
  // https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstrategymatrix
  const matrix = testJob.slice(testJob.indexOf('      matrix:'), testJob.indexOf('    steps:'));
  const [lists = '', excluded = ''] = matrix.split(/\n +exclude:/);
  let all: Job[] = [{}];
  for (const [, key, values] of lists.matchAll(/^ +([\w-]+): \[(.*)\]$/gm)) {
    const options = values!.split(',').map((v) => v.trim().replace(/^'|'$/g, ''));
    all = all.flatMap((job) => options.map((value) => ({ ...job, [key!]: value })));
  }
  const excludes = excluded
    .split(/\n +- /)
    .slice(1)
    .map((entry) => [...entry.matchAll(/([\w-]+): *'?([^',}\s]+)/g)]);
  return all.filter((job) => !excludes.some((pairs) => pairs.every(([, key, value]) => job[key!] === value)));
}

const fill = (text: string, job: Job) =>
  text.replace(/\$\{\{ *matrix\.([\w-]+) *\}\}/g, (_match, key: string) => job[key] ?? '');
const shard = (job: Job) => /--shard[= ](\d+\/\d+)/.exec(fill(steps[testStep()] ?? '', job))?.[1];

describe('CI test jobs', () => {
  it.each(NODE_VERSIONS)('Node %s runs two Windows halves and one Linux job with every test file', (version) => {
    const started = jobs()
      .filter((job) => job['node-version'] === version)
      .map((job) => `${job['os']} ${shard(job)}`);
    expect(started.sort()).toEqual(['ubuntu-latest 1/1', 'windows-latest 1/2', 'windows-latest 2/2']);
  });

  it('gives each job its own name, with the half in the Windows names', () => {
    const name = /^ {4}name: (.*)$/m.exec(testJob)![1]!;
    const names = jobs().map((job) => fill(name, job));
    expect(new Set(names).size).toBe(NODE_VERSIONS.length * 3);
    for (const half of ['1/2', '2/2']) {
      expect(names.filter((n) => n.includes('windows-latest') && n.includes(half))).toHaveLength(NODE_VERSIONS.length);
    }
  });
});

/** Runs the git step the way GitHub runs a `shell: bash` step and returns the folders it puts on PATH. */
function runGitStep(env: Record<string, string> = {}) {
  const pathFile = join(mkdtempSync(join(tmpdir(), 'lw-github-path-')), 'path');
  writeFileSync(pathFile, '');
  const name = /name: (.*)/.exec(steps[gitStep()] ?? '')?.[1] ?? 'git --exec-path';
  // https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsshell
  const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', stepScript(CI, name)], {
    encoding: 'utf8',
    env: { ...process.env, ...env, GITHUB_PATH: pathFile },
  });
  const added = readFileSync(pathFile, 'utf8').split(/\r?\n/).filter(Boolean);
  return { status: r.status, output: r.stdout + r.stderr, added };
}

/** A Git for Windows folder and a PATH whose `git` reports it. */
function fakeGitForWindows() {
  const root = join(mkdtempSync(join(tmpdir(), 'lw-git-for-windows-')), 'Program Files', 'Git', 'ucrt64');
  const bin = join(root, 'bin');
  const launcher = join(root, 'launcher');
  mkdirSync(join(root, 'libexec', 'git-core'), { recursive: true });
  mkdirSync(bin);
  mkdirSync(launcher);
  writeFileSync(
    join(launcher, 'git'),
    `#!/bin/sh\n[ "$1" = --exec-path ] && echo '${join(root, 'libexec', 'git-core')}'\n`,
  );
  chmodSync(join(launcher, 'git'), 0o755);
  return { bin, env: { PATH: `${launcher}${delimiter}${process.env['PATH']}` } };
}

describe('CI step that starts git without its launcher', () => {
  it('runs in bash on Windows only, before the tests', () => {
    const step = steps[gitStep()] ?? '';
    expect(step).toMatch(/^\s+(- )?if: .*(runner\.os == 'Windows'|matrix\.os == 'windows-latest')/m);
    expect(step).toMatch(/^\s+shell: bash$/m);
    expect(gitStep()).toBeLessThan(testStep());
  });

  // On Windows bash puts its own git folder first, so a stand-in git is never reached there.
  describe.skipIf(process.platform === 'win32')('with a stand-in git', () => {
    it('puts the folder of the real git.exe on PATH', () => {
      const { bin, env } = fakeGitForWindows();
      writeFileSync(join(bin, 'git.exe'), '');
      const r = runGitStep(env);
      expect(r.status, r.output).toBe(0);
      expect(r.added.map((folder) => resolve(folder))).toEqual([bin]);
    });

    it('prints a notice and leaves PATH alone when git.exe is not there', () => {
      const r = runGitStep(fakeGitForWindows().env);
      expect(r.status, r.output).toBe(0);
      expect(r.output).toContain('::notice');
      expect(r.added).toEqual([]);
    });
  });

  it.runIf(process.platform === 'win32')('adds a folder Windows programs can open, holding git.exe', () => {
    const r = runGitStep();
    expect(r.status, r.output).toBe(0);
    expect(r.added).toHaveLength(1);
    expect(existsSync(join(r.added[0]!, 'git.exe'))).toBe(true);
  });
});
