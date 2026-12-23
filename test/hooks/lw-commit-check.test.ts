import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changeFiles, indexFiles, taskRepoOn, writeConfig } from './commit-branch-helpers.js';
import { git, makeBareRepo, runLw } from './helpers.js';
import { runLwWithOpenStdin } from './open-stdin.js';
import { refusesWith, snapshot } from './refusal-helpers.js';

/** The values of the JSON `commit --check` prints: the current branch and why it is blocked. */
function check(repo: string): unknown[] {
  const r = runLw(repo, ['commit', '--check']);
  expect(r.code, r.stderr).toBe(0);
  return Object.values(JSON.parse(r.stdout));
}

describe('lw.mjs commit --check', () => {
  it('prints the branch and a null reason on a working branch', () => {
    const values = check(taskRepoOn('feature-x'));
    expect(values).toHaveLength(2);
    expect(values).toEqual(expect.arrayContaining(['feature-x', null]));
  });

  it.each([
    ['main', 'main', /\bmain\b.|.\bmain\b/],
    ['a branch in protectedBranches', 'release', /protectedBranches/],
  ])('prints the branch and the reason on %s and exits 0', (_name, branch, reason) => {
    const repo = taskRepoOn(branch);
    writeConfig(repo, { protectedBranches: ['release'] });
    const values = check(repo);
    expect(values).toHaveLength(2);
    expect(values).toContain(branch);
    expect(values).toContainEqual(expect.stringMatching(reason));
  });

  it('prints the reason on a detached HEAD', () => {
    expect(check(taskRepoOn(null))).toContainEqual(expect.stringMatching(/detached/));
  });

  it('works without an active task and creates no .loopwright folder', () => {
    const repo = makeBareRepo();
    git(repo, ['switch', '-q', '-c', 'feature-x']);
    expect(check(repo)).toEqual(expect.arrayContaining(['feature-x', null]));
    expect(existsSync(join(repo, '.loopwright'))).toBe(false);
  });

  it('leaves the index and the task as they were', () => {
    const repo = taskRepoOn('work');
    changeFiles(repo);
    const before = snapshot(repo);
    check(repo);
    expect(indexFiles(repo)).toEqual([]);
    expect(snapshot(repo)).toEqual(before);
  });

  it('does not wait for stdin', async () => {
    const r = await runLwWithOpenStdin(taskRepoOn('work'), ['commit', '--check']);
    expect(r.finished).toBe(true);
    expect(r.code, r.stderr).toBe(0);
  });

  it.each(['zzextra', '--zzflag', '--prepare', '--on-blocked-branch'])(
    'refuses %s by name and changes nothing',
    (extra) => {
      const repo = taskRepoOn('work');
      changeFiles(repo);
      refusesWith(repo, ['commit', '--check', extra], new RegExp(`commit: unused ${extra}$`, 'm'));
      expect(indexFiles(repo)).toEqual([]);
    },
  );
});
