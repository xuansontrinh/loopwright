import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';

const TASK = 'tasks/2026-11-08-x.md';
const MESSAGE = 'Add the widget\n\nUsers asked for it.\n';

function taskRepo(): string {
  const repo = makeRepo();
  git(repo, ['config', 'user.name', 'Test']);
  git(repo, ['config', 'user.email', 't@example.com']);
  git(repo, ['switch', '-q', '-c', 'work']);
  runLw(repo, ['start', TASK]);
  return repo;
}

function changeFiles(repo: string): void {
  writeFileSync(join(repo, 'a.txt'), 'two\n');
  writeFileSync(join(repo, 'new.txt'), 'new\n');
  mkdirSync(join(repo, 'dir'));
  writeFileSync(join(repo, 'dir', 'deep.txt'), 'deep\n');
}

const indexFiles = (repo: string) => git(repo, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean);
const history = (repo: string) => JSON.parse(runLw(repo, ['status']).stdout).history as { event: string }[];
const commitEvents = (repo: string) => history(repo).filter((e) => e.event === 'commit');

function installHook(repo: string, script: string): void {
  const hook = join(repo, '.git', 'hooks', 'pre-commit');
  writeFileSync(hook, `#!/bin/sh\n${script}\n`);
  chmodSync(hook, 0o755);
}

describe('lw.mjs commit --prepare', () => {
  it('adds changed and new files to the index, lists them and makes no commit', () => {
    const repo = taskRepo();
    const head = git(repo, ['rev-parse', 'HEAD']);
    changeFiles(repo);
    const r = runLw(repo, ['commit', '--prepare']);
    expect(r.code).toBe(0);
    expect(indexFiles(repo).sort()).toEqual(['a.txt', 'dir/deep.txt', 'new.txt']);
    for (const f of ['a.txt', 'dir/deep.txt', 'new.txt']) expect(r.stdout).toContain(f);
    expect(r.stdout).not.toContain('.loopwright');
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
  });
});

describe('lw.mjs commit', () => {
  it('commits exactly what is in the index, prints the commit id and records it in the history', () => {
    const repo = taskRepo();
    changeFiles(repo);
    git(repo, ['add', '-A']);
    git(repo, ['restore', '--staged', 'new.txt']);
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code).toBe(0);
    const id = git(repo, ['rev-parse', 'HEAD']);
    expect(git(repo, ['show', '--name-only', '--format=', 'HEAD']).split('\n').sort()).toEqual([
      'a.txt',
      'dir/deep.txt',
    ]);
    expect(git(repo, ['log', '-1', '--format=%B']).trim()).toBe(MESSAGE.trim());
    expect(git(repo, ['status', '--porcelain'])).toContain('?? new.txt');
    expect(r.stdout).toContain(id.slice(0, 7));
    const events = commitEvents(repo);
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0])).toContain(id.slice(0, 7));
  });

  it('leaves the upstream branch where it was', () => {
    const repo = taskRepo();
    const origin = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-origin-')));
    git(origin, ['init', '-q', '--bare', '-b', 'main']);
    git(repo, ['remote', 'add', 'origin', origin]);
    git(repo, ['push', '-q', '-u', 'origin', 'main']);
    const upstream = git(origin, ['rev-parse', 'main']);
    changeFiles(repo);
    git(repo, ['add', '-A']);
    expect(runLw(repo, ['commit'], MESSAGE).code).toBe(0);
    expect(git(repo, ['rev-parse', 'HEAD'])).not.toBe(upstream);
    expect(git(origin, ['rev-parse', 'main'])).toBe(upstream);
    expect(git(repo, ['rev-parse', 'origin/main'])).toBe(upstream);
  });

  it.each([
    ['an empty message', '', /loopwright: commit.*message/i],
    ['a blank message', '  \n\n', /loopwright: commit.*message/i],
  ])('fails with its own message on %s and makes no commit', (_name, input, expected) => {
    const repo = taskRepo();
    changeFiles(repo);
    git(repo, ['add', '-A']);
    const head = git(repo, ['rev-parse', 'HEAD']);
    const r = runLw(repo, ['commit'], input);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(expected);
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
    expect(commitEvents(repo)).toEqual([]);
  });

  it('fails with its own message when nothing is in the index and makes no commit', () => {
    const repo = taskRepo();
    changeFiles(repo);
    const head = git(repo, ['rev-parse', 'HEAD']);
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/loopwright: commit.*(nothing|no files|empty)/i);
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
    expect(commitEvents(repo)).toEqual([]);
  });

  it('shows git hook error, records no commit and keeps the index when a hook rejects the commit', () => {
    const repo = taskRepo();
    changeFiles(repo);
    git(repo, ['add', '-A']);
    const head = git(repo, ['rev-parse', 'HEAD']);
    const staged = indexFiles(repo);
    installHook(repo, 'echo "lint failed in a.txt" >&2\nexit 1');
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code).not.toBe(0);
    expect(r.stdout + r.stderr).toContain('lint failed in a.txt');
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
    expect(indexFiles(repo)).toEqual(staged);
    expect(commitEvents(repo)).toEqual([]);
  });

  it('commits after a hook rewrote a file and names the rewritten file', () => {
    const repo = taskRepo();
    changeFiles(repo);
    git(repo, ['add', '-A']);
    installHook(repo, 'echo formatted > dir/deep.txt\ngit add dir/deep.txt');
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code).toBe(0);
    expect(git(repo, ['show', 'HEAD:dir/deep.txt'])).toBe('formatted');
    expect(r.stdout).toContain('dir/deep.txt');
    expect(r.stdout).toMatch(/rewr/i);
    expect(commitEvents(repo)).toHaveLength(1);
  });
});
