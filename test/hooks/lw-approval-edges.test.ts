import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { approve, buildingRepo, editBlock, REASON } from './approved-edit-fixtures.js';
import { changeFiles, taskRepoOn } from './commit-branch-helpers.js';
import { runLw } from './helpers.js';
import { refusesWith } from './refusal-helpers.js';

const context = (repo: string) => runLw(repo, ['context', 'main']).stdout;
const OPEN = 'The user approved an edit of a.txt';

describe('an open approval', () => {
  it('stays when the current stage is recorded again', () => {
    const repo = buildingRepo();
    approve(repo);
    runLw(repo, ['stage', 'build']);
    expect(editBlock(repo)).toBeNull();
  });

  it('ends with a forced restart', () => {
    const repo = buildingRepo();
    approve(repo);
    expect(runLw(repo, ['start', 'tasks/2026-11-08-x.md', '--force']).code).toBe(0);
    runLw(repo, ['stage', 'build']);
    expect(editBlock(repo)).toContain('a.txt is a locked acceptance test');
  });

  it('is named in the starting context until the re-lock, but not while the task file is missing', () => {
    const repo = buildingRepo();
    approve(repo);
    expect(context(repo)).not.toContain(OPEN);
    const file = join(repo, '.loopwright/tasks/2026-11-08-x.md');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '# x\n');
    expect(context(repo)).toContain(OPEN);
    runLw(repo, ['lock', 'a.txt']);
    expect(context(repo)).not.toContain(OPEN);
  });

  it('is not flagged when one lock call names the file twice', () => {
    const repo = buildingRepo();
    approve(repo);
    expect(runLw(repo, ['lock', 'a.txt', './a.txt']).code).toBe(0);
    const check = JSON.parse(runLw(repo, ['check-locks']).stdout);
    expect(check.lockedAfterBuild).toEqual([]);
    expect(check.accepted).toEqual([{ path: 'a.txt', reason: REASON }]);
  });
});

describe('lw.mjs commit --prepare', () => {
  it('refuses --skip-hooks, since it runs no hook', () => {
    const repo = taskRepoOn('work');
    changeFiles(repo);
    refusesWith(repo, ['commit', '--prepare', '--skip-hooks'], /commit: unused --skip-hooks$/m);
  });
});
