import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  FIRST_FAIL,
  FLAT_BODY,
  LARGE_BODY,
  bothTasks,
  built,
  firstSlicePassed,
  passed,
  pickMinor,
  pieceText,
  reviewed,
} from './finished-work-fixtures.js';
import { TASK, taskText } from './lw-write-helpers.js';
import { nowOf } from './progress-trail-fixtures.js';
import { progressOf } from './task-file-fixtures.js';

const PICKED = 'src/one.ts:9 — first-minor; proof';

const LONG = { timeout: 60_000 };

const nowLineOf = (repo: string) => nowOf(progressOf(taskText(repo)));

it('a large task counts and goes on as in a single file, through the whole branch and minor fixes', LONG, () => {
  const { folder, run, sameStep } = bothTasks(LARGE_BODY);
  firstSlicePassed(run);
  sameStep();
  pieceText(folder, 'S1.md');
  built(run, 'S2');
  expect(nowLineOf(folder)).toContain('slice 1 passed after 1 fix round');
  reviewed(run, 'fail', 'S2', ...FIRST_FAIL);
  sameStep();
  run(['stage', 'build']);
  passed(run, 'S2');
  sameStep();

  reviewed(run, 'fail', 'whole', ...FIRST_FAIL);
  run(['add', 'work-item', '--slice', 'whole'], 'whole-item\n');
  run(['stage', 'build']);
  sameStep();
  run(['mark', 'W4', 'done']);
  reviewed(run, 'pass', 'whole');
  sameStep();
  pickMinor(run, PICKED);
  sameStep();
  pieceText(folder, 'whole-branch.md');

  run(['add', 'work-item', '--slice', 'whole'], 'minor-item\n');
  run(['stage', 'build']);
  reviewed(run, 'fail', 'whole', ...FIRST_FAIL);
  run(['stage', 'build']);
  sameStep();
  run(['mark', 'W5', 'done']);
  reviewed(run, 'pass', 'whole');
  sameStep();
  pieceText(folder, 'minor-fixes.md');
  run(['reopen', 'test', 'one more case', '--slice', 'S1']);
  sameStep();
  built(run, 'S1');
  reviewed(run, 'fail', 'S1', ...FIRST_FAIL);
  run(['stage', 'build']);
  expect(nowLineOf(folder)).toContain('fix round 2 of 3');
});

it('a task without slices counts and goes on as in a single file', LONG, () => {
  const { folder, run, sameStep } = bothTasks(FLAT_BODY);
  for (const stage of ['test', 'build']) run(['stage', stage]);
  reviewed(run, 'fail', undefined, ...FIRST_FAIL);
  run(['stage', 'build']);
  reviewed(run, 'pass', undefined);
  sameStep();
  pieceText(folder, 'task.md');
  pickMinor(run, PICKED);
  sameStep();
  run(['add', 'work-item'], 'minor-item\n');
  run(['stage', 'build']);
  reviewed(run, 'pass', undefined);
  sameStep();
  pieceText(folder, 'minor-fixes.md');
  run(['stage', 'done']);
  run(['reopen', 'test', 'one more case']);
  sameStep();
  run(['stage', 'build']);
  reviewed(run, 'fail', undefined, ...FIRST_FAIL);
  sameStep();
});

it('round numbers go on and fix rounds start again after a scope change of a passed slice', LONG, () => {
  const { folder, run, sameStep } = bothTasks(LARGE_BODY);
  firstSlicePassed(run);
  built(run, 'S2');
  passed(run, 'S2');
  pieceText(folder, 'S1.md');
  run(['add', 'scope-change'], 'siblings included\n');
  sameStep();
  run(['reopen', 'plan', 'siblings included', '--slice', 'S1']);
  sameStep();

  built(run, 'S1');
  reviewed(run, 'fail', 'S1', ...FIRST_FAIL);
  expect(taskText(folder)).toContain('- S1 R3: fail');
  run(['stage', 'build']);
  expect(nowLineOf(folder)).toContain('fix round 1 of 3');
  passed(run, 'S1');
  sameStep();
  run(['stage', 'review']);
  expect(nowLineOf(folder)).toContain('slice 1 passed after 1 fix round ');
});

it('a task whose state file is made again from the task file counts and goes on as in a single file', LONG, () => {
  const { folder, oneFile, run, sameStep } = bothTasks(LARGE_BODY);
  firstSlicePassed(run);
  built(run, 'S2');
  reviewed(run, 'fail', 'S2', ...FIRST_FAIL);
  for (const repo of [folder, oneFile]) rmSync(join(repo, '.loopwright/state'), { recursive: true });
  run(['start', TASK]);
  sameStep();

  run(['stage', 'build']);
  expect(nowLineOf(folder)).toContain('**Now: Build, slice 2 of 2 (second-title)** · fix round 1 of 3');
  pieceText(folder, 'S1.md');
  expect(taskText(folder)).not.toContain('first-behavior');
  passed(run, 'S2');
  sameStep();
  reviewed(run, 'pass', 'whole');
  sameStep();
  pieceText(folder, 'whole-branch.md');
});
