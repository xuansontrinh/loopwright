import { describe, expect, it } from 'vitest';
import { changeFiles, indexFiles, MESSAGE, SUGGESTED, taskRepoOn, writeConfig } from './commit-branch-helpers.js';
import { git, runLw } from './helpers.js';

const setOriginDefault = (repo: string, name: string) => {
  git(repo, ['update-ref', `refs/remotes/origin/${name}`, 'HEAD']);
  git(repo, ['symbolic-ref', 'refs/remotes/origin/HEAD', `refs/remotes/origin/${name}`]);
};

describe.each([
  ['main', 'main', null, /main/],
  ['master', 'master', null, /master/],
  ['the default branch origin/HEAD points at', 'trunk', setOriginDefault, /default branch/i],
  [
    'a branch in config.json protectedBranches',
    'release',
    (repo: string) => writeConfig(repo, { protectedBranches: ['release'] }),
    /protectedBranches/,
  ],
  [
    'main with a config.json that has no protectedBranches',
    'main',
    (repo: string) => writeConfig(repo, { maxFixRounds: 3 }),
    /main/,
  ],
  ['a detached HEAD', null, null, /detached/i],
] as const)('on %s', (_name, branch, setup, reason) => {
  const blockedRepo = () => {
    const repo = taskRepoOn(branch);
    if (setup) setup(repo, branch ?? '');
    changeFiles(repo);
    return repo;
  };

  it('commit --prepare exits 1 naming the branch, the reason and a suggested branch name, and leaves the index unchanged', () => {
    const repo = blockedRepo();
    const r = runLw(repo, ['commit', '--prepare']);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/loopwright: commit/);
    expect(r.stderr).toMatch(reason);
    if (branch) expect(r.stderr).toContain(branch);
    expect(r.stderr).toContain(SUGGESTED);
    expect(r.stderr).not.toMatch(/protected on GitHub/i);
    expect(indexFiles(repo)).toEqual([]);
  });

  it('commit exits 1 with the same refusal and makes no commit', () => {
    const repo = blockedRepo();
    git(repo, ['add', '-A']);
    const head = git(repo, ['rev-parse', 'HEAD']);
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(reason);
    expect(r.stderr).toContain(SUGGESTED);
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
    expect(indexFiles(repo).sort()).toEqual(['a.txt', 'dir/deep.txt']);
  });
});

describe('on a working branch', () => {
  it('commit --prepare and commit succeed on feature-x', () => {
    const repo = taskRepoOn('feature-x');
    changeFiles(repo);
    const prepared = runLw(repo, ['commit', '--prepare']);
    expect(prepared.code, prepared.stderr).toBe(0);
    expect(indexFiles(repo).sort()).toEqual(['a.txt', 'dir/deep.txt']);
    const committed = runLw(repo, ['commit'], MESSAGE);
    expect(committed.code, committed.stderr).toBe(0);
    expect(git(repo, ['log', '-1', '--format=%s'])).toBe('Add the widget');
  });
});
