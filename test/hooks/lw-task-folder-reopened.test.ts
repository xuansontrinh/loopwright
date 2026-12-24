import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { expectParts } from './context-fixtures.js';
import {
  FIRST_FAIL,
  FIRST_SLICE,
  FLAT_BODY,
  FLAT_WORK,
  LARGE_BODY,
  built,
  firstSlicePassed,
  mainLog,
  passed,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
  summaryLine,
} from './finished-work-fixtures.js';
import { sectionOf, taskText } from './lw-write-helpers.js';
import { wholeTask } from './task-folder-fixtures.js';

/** Each of `parts` is on exactly one line of the main file and its folder. */
function expectOnce(repo: string, parts: string[]): void {
  for (const part of parts) expect(lines(wholeTask(repo), part), part).toHaveLength(1);
}

const LINES = ['- AC1 first-behavior', '- AC2 other-first-behavior', '- interface: src/one.ts'];
const ROUNDS = ['- S1 R1: fail', '- S1 R2: pass'];

describe('a passed slice that is reopened', () => {
  it.each([
    ['plan', '⬜ [todo]'],
    ['test', '✅ [passed]'],
  ])('to %s returns with all its entries and leaves again at its next pass', (target, mark) => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    built(run, 'S2');
    expectParts(taskText(repo), [], [...FIRST_SLICE, ...ROUNDS]);

    run(['reopen', target, 'one more case', '--slice', 'S1']);
    const main = taskText(repo);
    expectParts(main, [...FIRST_SLICE, ...ROUNDS, 'first-slice-choice', 'later-minor', 'second-item']);
    expect(lines(sectionOf(main, 'Slices')!, /^- S1 /)).toEqual([`- S1 ${mark} first-title — AC1, AC2`]);
    expectOnce(repo, [...LINES, 'first-finding', 'later-minor']);

    built(run, 'S1');
    passed(run, 'S1');
    const work = [...FIRST_SLICE, ...ROUNDS, '- S1 R3: pass', 'first-finding', 'later-minor'];
    expectParts(pieceText(repo, 'S1.md'), work);
    expectParts(taskText(repo), ['second-item'], [...work, 'first-slice-choice']);
    expectOnce(repo, [...LINES, ...ROUNDS, '- S1 R3: pass', 'first-finding', 'later-minor']);
    expect(summaryLine(repo, 'S1.md')).toMatch(/\bafter 1 fix round\b/);
  });

  it('is the only one that returns', () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    built(run, 'S2');
    passed(run, 'S2');
    run(['reopen', 'test', 'one more case', '--slice', 'S2']);
    expectParts(taskText(repo), ['second-item', '- S2 R1: pass'], [...FIRST_SLICE, ...ROUNDS]);
    summaryLine(repo, 'S1.md');
  });
});

it.each(['plan', 'test'])(
  'a task without slices reopened to %s returns and leaves again at its next pass',
  (target) => {
    const repo = plannedTask(FLAT_BODY);
    const run = runIn(repo);
    for (const stage of ['test', 'build']) run(['stage', stage]);
    reviewed(run, 'pass', undefined, ...FIRST_FAIL);
    run(['stage', 'done']);
    expectParts(taskText(repo), [], [...FLAT_WORK, '- R1: pass']);

    run(['reopen', target, 'one more case']);
    expectParts(taskText(repo), [...FLAT_WORK, '- R1: pass', 'first-finding', 'first-minor']);
    for (const stage of ['test', 'build']) run(['stage', stage]);
    reviewed(run, 'pass', undefined);
    const work = [...FLAT_WORK, '- R1: pass', 'first-finding', '- R2: pass'];
    expectParts(pieceText(repo, 'task.md'), work);
    expectParts(taskText(repo), [], work);
    expectOnce(repo, [...LINES, 'first-finding', '- R1: pass', '- R2: pass']);
  },
);

it('whole-branch work reopened from Done returns and leaves again at its next pass', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  for (const slice of ['S1', 'S2']) run(['mark', slice, 'passed']);
  run(['stage', 'build']);
  reviewed(run, 'fail', 'whole', ['finding', 'src/one.ts:3: fix — whole-finding']);
  run(['add', 'work-item', '--slice', 'whole'], 'whole-item\n');
  run(['stage', 'build']);
  reviewed(run, 'pass', 'whole');
  run(['stage', 'done']);
  const work = ['whole-item', '- whole R1: fail', '- whole R2: pass'];
  expectParts(taskText(repo), [], work);

  run(['reopen', 'test', 'one more case']);
  expectParts(taskText(repo), work, FIRST_SLICE);
  for (const stage of ['test', 'build']) run(['stage', stage]);
  reviewed(run, 'pass', 'whole');
  expectParts(pieceText(repo, 'whole-branch.md'), [...work, '- whole R3: pass', 'whole-finding']);
  expectParts(taskText(repo), [], [...work, '- whole R3: pass']);
  expectOnce(repo, [...work, '- whole R3: pass', 'whole-finding']);
});

it('a round of several slices leaves when all of them passed and is stored once, linked from the other file', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  firstSlicePassed(run);
  built(run, 'S2');
  passed(run, 'S2');
  run(['reopen', 'plan', 'both change', '--slice', 'S1,S2']);
  built(run, 'S1', 'S2');
  reviewed(run, 'pass', 'S1,S2', ['minor', 'src/one.ts:20 — shared-minor; proof']);
  const shared = ['- S1,S2 R1: pass', 'shared-minor'];

  run(['mark', 'S1', 'passed']);
  expectParts(mainLog(repo), shared);
  run(['mark', 'S2', 'passed']);
  expectParts(taskText(repo), [], shared);
  expectOnce(repo, shared);

  const files = ['S1.md', 'S2.md'];
  const holder = files.find((name) => pieceText(repo, name).includes(shared[0]!))!;
  expect(holder).toBeDefined();
  expect(pieceText(repo, holder)).toContain('shared-minor');
  const other = files.find((name) => name !== holder)!;
  expect(lines(pieceText(repo, other), `](${holder}`)).toHaveLength(1);
});
