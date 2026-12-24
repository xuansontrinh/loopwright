import { expect, it } from 'vitest';
import { expectParts } from './context-fixtures.js';
import {
  FIRST_FAIL,
  FLAT_BODY,
  FLAT_WORK,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
  summaryLine,
} from './finished-work-fixtures.js';
import { taskText } from './lw-write-helpers.js';

it('a task without slices moves its work to task.md at the passing review, not at a failed one', () => {
  const repo = plannedTask(FLAT_BODY);
  const run = runIn(repo);
  for (const stage of ['test', 'build']) run(['stage', stage]);
  reviewed(run, 'fail', undefined, ...FIRST_FAIL);
  expectParts(taskText(repo), [...FLAT_WORK, '- R1: fail', 'first-finding', 'first-minor']);

  run(['stage', 'build']);
  reviewed(run, 'pass', undefined, ['minor', 'src/one.ts:12 — later-minor; proof']);
  const work = [...FLAT_WORK, '- R1: fail', 'first-finding', 'first-minor', '- R2: pass', 'later-minor'];
  expectParts(pieceText(repo, 'task.md'), work);
  expectParts(taskText(repo), ['whole-task-choice'], work);
});

it('a task without slices keeps one line with the criteria met, the fix rounds and a link', () => {
  const repo = plannedTask(FLAT_BODY);
  const run = runIn(repo);
  for (const stage of ['test', 'build']) run(['stage', stage]);
  reviewed(run, 'fail', undefined, ...FIRST_FAIL);
  run(['stage', 'build']);
  reviewed(run, 'pass', undefined);
  expect(summaryLine(repo, 'task.md')).toMatch(/\b2 criteria met\b.*\bafter 1 fix round\b/);
});
