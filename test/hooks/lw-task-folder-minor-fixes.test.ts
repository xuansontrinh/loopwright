import { expect, it } from 'vitest';
import { expectParts } from './context-fixtures.js';
import {
  FLAT_BODY,
  FLAT_WORK,
  LARGE_BODY,
  type Run,
  pickMinor,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
  summaryLine,
} from './finished-work-fixtures.js';
import { taskText } from './lw-write-helpers.js';

const PICKED = 'src/shown.ts:9 — picked-minor; proof';

/** The nearest line above `item` that is not a work item: the heading it stands under. */
function headingOver(repo: string, item: string): string | undefined {
  const all = taskText(repo).split('\n');
  const at = all.findIndex((l) => l.includes(item));
  expect(at, `${item} in the main file`).toBeGreaterThan(-1);
  return all
    .slice(0, at)
    .filter((l) => l.trim() && !/^ *- W\d/.test(l))
    .at(-1);
}

const heading = (name: string) => new RegExp(`^(?:- |#+ (?:\\S+ )?)${name}$`);

const wholeBranchItem = (run: Run, text: string) => run(['add', 'work-item', '--slice', 'whole'], `${text}\n`);

/** Every slice passed, and a whole-branch review that passes after one fix round. */
function wholeBranchPassed(): { repo: string; run: Run } {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  for (const slice of ['S1', 'S2']) run(['mark', slice, 'passed']);
  run(['stage', 'build']);
  reviewed(run, 'fail', 'whole', ['finding', 'src/one.ts:3: fix — whole-finding']);
  wholeBranchItem(run, 'whole-item');
  run(['stage', 'build']);
  expect(headingOver(repo, 'whole-item')).toMatch(heading('Whole branch'));
  expectParts(taskText(repo), ['- whole R1: fail', 'whole-finding']);
  reviewed(run, 'pass', 'whole', ['minor', PICKED]);
  return { repo, run };
}

const WHOLE_WORK = ['whole-item', '- whole R1: fail', 'whole-finding', '- whole R2: pass'];

it('whole-branch work has its own heading while it runs and moves to whole-branch.md at its passing review', () => {
  const { repo } = wholeBranchPassed();
  expectParts(pieceText(repo, 'whole-branch.md'), WHOLE_WORK);
  expectParts(taskText(repo), [], WHOLE_WORK);
  expect(summaryLine(repo, 'whole-branch.md')).toMatch(/\bafter 1 fix round\b/);
});

it('the fixes of picked minor findings have a heading apart from the whole branch and move to minor-fixes.md', () => {
  const { repo, run } = wholeBranchPassed();
  pickMinor(run, PICKED);
  wholeBranchItem(run, 'minor-item');
  expect(headingOver(repo, 'minor-item')).toMatch(heading('Minor fixes'));
  expectParts(taskText(repo), [], ['whole-item']);

  run(['stage', 'build']);
  reviewed(run, 'pass', 'whole');
  const fixes = ['minor-item', '- whole R3: pass'];
  expectParts(pieceText(repo, 'minor-fixes.md'), [PICKED, ...fixes], WHOLE_WORK);
  expectParts(pieceText(repo, 'whole-branch.md'), WHOLE_WORK, fixes);
  expectParts(taskText(repo), [], [PICKED, ...fixes, ...WHOLE_WORK]);
  expect(summaryLine(repo, 'minor-fixes.md')).toMatch(/\bno fix rounds\b/);
});

it('a task without slices gets minor-fixes.md next to task.md', () => {
  const repo = plannedTask(FLAT_BODY);
  const run = runIn(repo);
  for (const stage of ['test', 'build']) run(['stage', stage]);
  reviewed(run, 'pass', undefined, ['minor', PICKED]);
  pickMinor(run, PICKED);
  run(['add', 'work-item'], 'minor-item\n');
  expect(headingOver(repo, 'minor-item')).toMatch(heading('Minor fixes'));
  expectParts(taskText(repo), [], FLAT_WORK);

  run(['stage', 'build']);
  reviewed(run, 'pass', undefined);
  const fixes = ['minor-item', '- R2: pass'];
  expectParts(pieceText(repo, 'minor-fixes.md'), [PICKED, ...fixes], [...FLAT_WORK, '- R1: pass']);
  expectParts(pieceText(repo, 'task.md'), [...FLAT_WORK, '- R1: pass'], fixes);
  expectParts(taskText(repo), [], [PICKED, ...fixes, ...FLAT_WORK]);
  for (const name of ['task.md', 'minor-fixes.md']) summaryLine(repo, name);
});
