import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changeFiles, indexFiles, MESSAGE, taskRepoOn } from './commit-branch-helpers.js';
import { git, runLw } from './helpers.js';

const tmp = (prefix: string) => realpathSync.native(mkdtempSync(join(tmpdir(), prefix)));

/** A gh that answers `gh api` for a branch (the `protected` flag) and for its rules, and fails for anything it cannot answer. */
function fakeGh(answers: { protected: boolean; rules: object[] } | 'fails'): Record<string, string> {
  const dir = tmp('lw-gh-');
  const body =
    answers === 'fails'
      ? 'echo "gh: not signed in" >&2\nexit 1'
      : [
          'case "$*" in',
          `  *rules/branches*) echo '${JSON.stringify(answers.rules)}';;`,
          `  *branches/*) echo '${JSON.stringify({ protected: answers.protected })}';;`,
          `  *) echo '{}';;`,
          'esac',
        ].join('\n');
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\n${body}\n`);
  chmodSync(join(dir, 'gh'), 0o755);
  return { PATH: `${dir}${delimiter}${process.env.PATH}` };
}

function pathWithoutGh(): Record<string, string> {
  const dir = tmp('lw-nogh-');
  symlinkSync(process.execPath, join(dir, 'node'));
  symlinkSync(execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), join(dir, 'git'));
  return { PATH: dir };
}

function githubRepo(remote = 'https://github.com/acme/widget.git'): string {
  const repo = taskRepoOn('feature-x');
  git(repo, ['remote', 'add', 'origin', remote]);
  changeFiles(repo);
  git(repo, ['add', '-A']);
  return repo;
}

describe.skipIf(process.platform === 'win32')('commit and GitHub protection', () => {
  it.each([
    ['a branch protection rule', { protected: true, rules: [] }],
    ['an active ruleset rule', { protected: false, rules: [{ type: 'pull_request', ruleset_id: 7 }] }],
  ])('refuses on %s with the reason protected on GitHub, in both commands', (_name, answers) => {
    const repo = githubRepo();
    const env = fakeGh(answers);
    const head = git(repo, ['rev-parse', 'HEAD']);
    git(repo, ['reset', '-q']);
    const prepared = runLw(repo, ['commit', '--prepare'], undefined, env);
    expect(prepared.code).toBe(1);
    expect(prepared.stderr).toMatch(/protected on GitHub/i);
    expect(prepared.stderr).toContain('feature-x');
    expect(indexFiles(repo)).toEqual([]);
    git(repo, ['add', '-A']);
    const r = runLw(repo, ['commit'], MESSAGE, env);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/protected on GitHub/i);
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
  });

  it('commits when neither a protection rule nor a ruleset applies', () => {
    const repo = githubRepo();
    const r = runLw(repo, ['commit'], MESSAGE, fakeGh({ protected: false, rules: [] }));
    expect(r.code, r.stderr).toBe(0);
  });

  it('commits when gh fails', () => {
    const repo = githubRepo();
    const r = runLw(repo, ['commit'], MESSAGE, fakeGh('fails'));
    expect(r.code, r.stderr).toBe(0);
  });

  it('commits when gh is not installed', () => {
    const repo = githubRepo();
    const r = runLw(repo, ['commit'], MESSAGE, pathWithoutGh());
    expect(r.code, r.stderr).toBe(0);
  });

  it('commits when the remote is not on GitHub, without asking gh', () => {
    const repo = githubRepo('https://git.example.com/acme/widget.git');
    const r = runLw(repo, ['commit'], MESSAGE, fakeGh({ protected: true, rules: [] }));
    expect(r.code, r.stderr).toBe(0);
  });
});
