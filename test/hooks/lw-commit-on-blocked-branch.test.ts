import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from '../helpers.js';
import { changeFiles, indexFiles, MESSAGE, taskRepoOn, writeConfig } from './commit-branch-helpers.js';
import { git, runLw } from './helpers.js';
import { refusesWith } from './refusal-helpers.js';

const FLAG = '--on-blocked-branch';

function blockedRepo(branch: string | null): string {
  const repo = taskRepoOn(branch);
  writeConfig(repo, { protectedBranches: ['release'] });
  changeFiles(repo);
  return repo;
}

describe.each([
  ['main', 'main'],
  ['a detached HEAD', null],
  ['a branch in protectedBranches', 'release'],
])('lw.mjs commit --on-blocked-branch on %s', (_name, branch) => {
  it('prepares and commits there', () => {
    const repo = blockedRepo(branch);
    const head = git(repo, ['rev-parse', 'HEAD']);
    const prepared = runLw(repo, ['commit', '--prepare', FLAG]);
    expect(prepared.code, prepared.stderr).toBe(0);
    expect(indexFiles(repo).sort()).toEqual(['a.txt', 'dir/deep.txt']);
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(head);
    const committed = runLw(repo, ['commit', FLAG], MESSAGE);
    expect(committed.code, committed.stderr).toBe(0);
    expect(git(repo, ['rev-parse', 'HEAD~1'])).toBe(head);
    expect(git(repo, ['log', '-1', '--format=%s'])).toBe('Add the widget');
    expect(git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).toBe(branch ?? 'HEAD');
  });
});

describe('lw.mjs commit without the flag after a commit that used it', () => {
  it('still refuses on the blocked branch', () => {
    const repo = blockedRepo('main');
    expect(runLw(repo, ['commit', '--prepare', FLAG]).code).toBe(0);
    expect(runLw(repo, ['commit', FLAG], MESSAGE).code).toBe(0);
    git(repo, ['rm', '-q', 'a.txt']);
    refusesWith(repo, ['commit'], /commit refused: .*\bmain\b/, MESSAGE);
    refusesWith(repo, ['commit', '--prepare'], /commit refused: .*\bmain\b/);
  });
});

describe('lw.mjs commit --on-blocked-branch with an extra word', () => {
  it('refuses the word by name and makes no commit', () => {
    const repo = blockedRepo('main');
    git(repo, ['add', '-A']);
    refusesWith(repo, ['commit', FLAG, 'zzextra'], /commit: unused zzextra$/m, MESSAGE);
  });
});

describe('the blocked-branch instructions', () => {
  const text = () => readContent('prompts/blocked-branch.md');

  it('warn once with the reason in the question that offers a new branch, committing there anyway, or skipping', () => {
    expect(lines(text(), /anyway/i, /branch/i, /skip/i)).not.toEqual([]);
    expect(text()).toMatch(/\b(one|single) warning\b|\bwarn\w*[^.\n]{0,40}\bonce\b|\bonce\b[^.\n]{0,20}\bwarn/i);
    expect(text()).toMatch(/warn[^\n]*reason|reason[^\n]*warn/i);
  });

  it('use the flag only after the user chose to commit there', () => {
    const flagged = lines(text(), FLAG);
    expect(flagged).not.toEqual([]);
    expect(flagged.join('\n')).toMatch(/anyway|chose|chooses|choice/i);
    expect(text().indexOf(FLAG)).toBeGreaterThan(text().indexOf('lw.mjs" resume'));
  });

  it('no longer forbid committing on a blocked branch outright', () => {
    const outright = lines(text(), /never commit on/i).filter((l) => !/unless|except|anyway/i.test(l));
    expect(text()).toContain(FLAG);
    expect(outright).toEqual([]);
  });
});

describe.each([
  ['the flow skill Gates list', () => readSkill('flow').split('\n## Gates')[1]!.split('\n## ')[0]!],
  [
    'the workflow doc stop list',
    () =>
      readRepoFile('docs/workflow.md').split('\n## Where loopwright stops and waits for you')[1]!.split('\n## ')[0]!,
  ],
  ['the dogfood checklist', () => readRepoFile('docs/dogfood-checklist.md')],
])('the new-branch question in %s', (_name, text) => {
  it('also offers committing there anyway', () => {
    expect(lines(text(), /^- /, /(new|working)[- ]branch/i, /anyway/i, /skip/i)).not.toEqual([]);
  });
});
