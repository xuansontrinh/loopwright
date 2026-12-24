import { expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { expectParts } from './context-fixtures.js';
import {
  FIRST_SLICE,
  LARGE_BODY,
  built,
  firstSlicePassed,
  passed,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
  summaryLine,
} from './finished-work-fixtures.js';
import { sectionOf, taskText } from './lw-write-helpers.js';
import { wholeTask } from './task-folder-fixtures.js';

const FIRST_ROUNDS = ['- S1 R1: fail', 'first-finding', 'first-minor', '- S1 R2: pass', 'later-minor'];

it('a passed slice has its criteria, work items and review rounds in its own file, and the open slice stays', () => {
  const repo = plannedTask(LARGE_BODY);
  firstSlicePassed(runIn(repo));

  expectParts(pieceText(repo, 'S1.md'), [...FIRST_SLICE, ...FIRST_ROUNDS], ['second-behavior', 'second-item']);
  const open = ['second-behavior', 'src/two.ts', 'second-title', 'second-item', 'second-slice-choice'];
  expectParts(taskText(repo), ['whole-task-choice', ...open], [...FIRST_SLICE, ...FIRST_ROUNDS]);
});

it('a decision for the passed slice alone leaves the main file with its reason', () => {
  const repo = plannedTask(LARGE_BODY);
  firstSlicePassed(runIn(repo));

  expect(taskText(repo)).not.toContain('first-slice-choice');
  expectParts(wholeTask(repo), ['first-slice-choice', 'first-slice-reason']);
});

it('a passed slice keeps one line with its title, criteria met, fix rounds and a link', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  firstSlicePassed(run);
  built(run, 'S2');
  passed(run, 'S2');

  const slices = sectionOf(taskText(repo), 'Slices')!;
  const expected = [
    ['S1', 'first-title', /\b2 criteria met\b.*\bafter 1 fix round\b/],
    ['S2', 'second-title', /\b1 criterion met\b.*\bno fix rounds\b/],
  ] as const;
  for (const [id, title, result] of expected) {
    const line = summaryLine(repo, `${id}.md`);
    expect(lines(slices, id)).toEqual([line]);
    expect(line).toMatch(new RegExp(`^- ${id} ✅ \\[passed\\] .*${title}`));
    expect(line).toMatch(result);
  }
  expect(slices.split('\n')).toHaveLength(2);
});

it('a slice stays in the main file until it is marked passed', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  built(run, 'S1');
  reviewed(run, 'pass', 'S1');
  expectParts(taskText(repo), [...FIRST_SLICE, '- S1 R1: pass', 'first-slice-choice']);

  run(['mark', 'S1', 'passed']);
  expectParts(taskText(repo), [], [...FIRST_SLICE, '- S1 R1: pass', 'first-slice-choice']);
});

it('a criterion that an open slice also lists stays in the main file until every slice that lists it has passed', () => {
  const repo = plannedTask(LARGE_BODY.replace('second-title — AC3', 'second-title — AC1, AC3'));
  const run = runIn(repo);
  const shared = '- AC1 first-behavior\n  - interface: src/one.ts\n  - test: test/one.test.ts\n';
  firstSlicePassed(run);
  expectParts(taskText(repo), [shared], ['- AC2 other-first-behavior']);

  built(run, 'S2');
  passed(run, 'S2');
  expectParts(taskText(repo), [], shared.trimEnd().split('\n'));
  expectParts(wholeTask(repo), [shared, '- AC2 other-first-behavior']);
});
