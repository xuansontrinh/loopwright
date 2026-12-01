import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changeFiles, MESSAGE, SUGGESTED, taskRepoOn } from './commit-branch-helpers.js';
import { git, runLw } from './helpers.js';

const header = (repo: string) => {
  const dir = join(repo, '.loopwright', 'tasks');
  return readFileSync(join(dir, readdirSync(dir)[0]!), 'utf8');
};
const stateBranch = (repo: string) => JSON.parse(runLw(repo, ['status']).stdout).branch;

describe('lw.mjs branch', () => {
  it('creates and switches to the named branch in place, keeping the changes, and records it in the task header and state', () => {
    const repo = taskRepoOn('main');
    changeFiles(repo);
    const head = git(repo, ['rev-parse', 'HEAD']);
    const r = runLw(repo, ['branch', 'my-work']);
    expect(r.code, r.stderr).toBe(0);
    expect(git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('my-work');
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
    expect(git(repo, ['status', '--porcelain'])).toContain('a.txt');
    expect(header(repo)).toMatch(/worktree:.*\(branch my-work\)/);
    expect(stateBranch(repo)).toBe('my-work');
  });

  it('lets the commit succeed afterwards', () => {
    const repo = taskRepoOn('main');
    changeFiles(repo);
    expect(runLw(repo, ['commit', '--prepare']).code).toBe(1);
    expect(runLw(repo, ['branch', 'my-work']).code).toBe(0);
    expect(runLw(repo, ['commit', '--prepare']).code).toBe(0);
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code, r.stderr).toBe(0);
  });

  it('uses the suggested name from the task title without a name', () => {
    const repo = taskRepoOn('main');
    const r = runLw(repo, ['branch']);
    expect(r.code, r.stderr).toBe(0);
    expect(git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).toBe(SUGGESTED);
    expect(stateBranch(repo)).toBe(SUGGESTED);
  });

  it('works from a detached HEAD', () => {
    const repo = taskRepoOn(null);
    const r = runLw(repo, ['branch', 'from-detached']);
    expect(r.code, r.stderr).toBe(0);
    expect(git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('from-detached');
  });

  it('fails with its own message on a taken name and stays where it was', () => {
    const repo = taskRepoOn('main');
    git(repo, ['branch', 'taken']);
    const r = runLw(repo, ['branch', 'taken']);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/loopwright: branch.*taken/i);
    expect(git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('main');
    expect(stateBranch(repo)).toBe('main');
  });
});
