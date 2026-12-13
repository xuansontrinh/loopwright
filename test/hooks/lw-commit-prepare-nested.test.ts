import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { taskRepoOn } from './commit-branch-helpers.js';
import { git, nestedRepo, runLw } from './helpers.js';

const LEFT_OUT = 'left out of the commit:';

function taskRepo(): string {
  const repo = taskRepoOn('work');
  writeFileSync(join(repo, 'a.txt'), 'two\n');
  return repo;
}

const stagedEntries = (repo: string) => git(repo, ['ls-files', '-s']).split('\n').filter(Boolean);
const fileLines = (stdout: string) => stdout.split(LEFT_OUT)[0]!;
const leftOutLines = (stdout: string) => stdout.split(LEFT_OUT)[1]!.split('\n');

describe('lw.mjs commit --prepare with folders git cannot share', () => {
  it.each([
    ['without a commit', false],
    ['with a commit', true],
  ])('a nested git repo %s is left out and named with the submodule hint', (_name, withCommit) => {
    const repo = taskRepo();
    nestedRepo(join(repo, 'nested'), 'inner.txt', withCommit);
    const r = runLw(repo, ['commit', '--prepare']);
    expect(r.code).toBe(0);
    expect(git(repo, ['diff', '--cached', '--name-only'])).toBe('a.txt');
    expect(stagedEntries(repo).some((l) => l.includes('nested'))).toBe(false);
    expect(fileLines(r.stdout)).toContain('a.txt');
    expect(fileLines(r.stdout)).not.toContain('nested');
    const line = leftOutLines(r.stdout).find((l) => l.includes('nested'))!;
    expect(line).toContain('nested git repo');
    expect(line).toContain('git submodule add');
  });

  it('a nested git repo deep inside a plain folder is left out while the folder plain files are staged', () => {
    const repo = taskRepo();
    mkdirSync(join(repo, 'x'));
    writeFileSync(join(repo, 'x', 'plain.txt'), 'plain\n');
    mkdirSync(join(repo, 'x', 'y'));
    nestedRepo(join(repo, 'x', 'y', 'deep'), 'inner.txt');
    const r = runLw(repo, ['commit', '--prepare']);
    expect(r.code).toBe(0);
    expect(git(repo, ['diff', '--cached', '--name-only']).split('\n').sort()).toEqual(['a.txt', 'x/plain.txt']);
    expect(stagedEntries(repo).some((l) => l.includes('x/y/deep'))).toBe(false);
    expect(leftOutLines(r.stdout).some((l) => l.includes('x/y/deep'))).toBe(true);
  });

  it('a linked worktree of this repo inside the checkout is left out and named as one', () => {
    const repo = taskRepo();
    git(repo, ['worktree', 'add', '-q', join(repo, 'wt'), '-b', 'other']);
    const r = runLw(repo, ['commit', '--prepare']);
    expect(r.code).toBe(0);
    expect(git(repo, ['diff', '--cached', '--name-only'])).toBe('a.txt');
    expect(stagedEntries(repo).some((l) => l.includes('wt'))).toBe(false);
    const line = leftOutLines(r.stdout).find((l) => l.includes('wt'))!;
    expect(line).toContain('linked worktree of this repo');
  });

  it('prints no left-out block when nothing is left out', () => {
    const repo = taskRepo();
    const r = runLw(repo, ['commit', '--prepare']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('a.txt');
    expect(r.stdout).not.toContain(LEFT_OUT);
  });
});
