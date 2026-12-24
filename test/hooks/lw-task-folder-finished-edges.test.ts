import { appendFileSync, chmodSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { expectParts } from './context-fixtures.js';
import {
  FIRST_FAIL,
  FIRST_SLICE,
  FLAT_BODY,
  LARGE_BODY,
  bothTasks,
  built,
  firstSlicePassed,
  mainLog,
  passed,
  pickMinor,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
  summaryLine,
} from './finished-work-fixtures.js';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { TASK, sectionOf, taskText } from './lw-write-helpers.js';
import { mainFile } from './started-task-fixtures.js';
import { canBlockWrites, nowLine, progressOf } from './task-file-fixtures.js';
import { folderOf, wholeTask } from './task-folder-fixtures.js';

const PICKED = 'src/one.ts:9 — first-minor; proof';

const folder = (repo: string) => join(repo, '.loopwright', folderOf(TASK));

/** Each work item and finding of the first slice is on one line of the main file and its folder. */
function expectOnce(repo: string): void {
  for (const part of ['- AC1 ', '- AC2 ', '- W1 ', '- W2 ', 'first-finding', 'first-minor', 'later-minor'])
    expect(lines(wholeTask(repo), part), part).toHaveLength(1);
}

describe.skipIf(!canBlockWrites)('a move that stops halfway loses nothing, and the next command ends it', () => {
  let locked = '';
  afterEach(() => locked && chmodSync(locked, 0o755));

  function runWithReadOnly(dir: string, repo: string, args: string[]) {
    chmodSync((locked = dir), 0o555);
    const r = runLw(repo, args);
    chmodSync(dir, 0o755);
    return r;
  }

  it('when a passed slice leaves the main file', () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    built(run, 'S1');
    reviewed(run, 'fail', 'S1', ...FIRST_FAIL);
    run(['stage', 'build']);
    reviewed(run, 'pass', 'S1', ['minor', 'src/one.ts:12 — later-minor; proof']);
    const [main, log] = [taskText(repo), run(['log'])];

    expect(runWithReadOnly(dirname(mainFile(repo)), repo, ['mark', 'S1', 'passed']).code).toBe(1);
    expect(taskText(repo)).toBe(main);
    expect(pieceText(repo, 'S1.md')).toContain('later-minor');
    expect(run(['log'])).toBe(log);

    run(['set', 'tier', 'large']);
    expectParts(taskText(repo), [...FIRST_SLICE, 'later-minor']);
    expectOnce(repo);
  });

  it('when a reopened slice is back in the main file and still in its own', () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    const log = run(['log']);

    runWithReadOnly(folder(repo), repo, ['mark', 'S1', 'todo']);
    expectParts(taskText(repo), [...FIRST_SLICE, 'later-minor']);
    expectParts(pieceText(repo, 'S1.md'), [...FIRST_SLICE, 'later-minor']);
    expect(run(['log'])).toBe(log);

    run(['set', 'tier', 'large']);
    expectOnce(repo);
    expect(run(['log'])).toBe(log);
  });
});

describe('lines edited by hand', () => {
  it('are kept: the title in the line of a finished slice, and entries and notes in its file', () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    const file = join(folder(repo), 'S1.md');
    writeFileSync(mainFile(repo), taskText(repo).replaceAll('first-title', 'title-by-hand'));
    writeFileSync(file, pieceText(repo, 'S1.md').replace('first-item', 'item-by-hand'));
    appendFileSync(file, '\nA note at the end.\n');

    run(['reopen', 'plan', 'one more case', '--slice', 'S1']);
    expectParts(taskText(repo), ['- S1 ⬜ [todo] title-by-hand — AC1, AC2', 'item-by-hand'], ['A note']);
    built(run, 'S1');
    passed(run, 'S1');
    expectParts(pieceText(repo, 'S1.md'), ['title-by-hand', 'item-by-hand', 'A note at the end.']);
  });

  it.each([
    ['emptied', (file: string) => writeFileSync(file, '')],
    ['deleted', (file: string) => rmSync(file)],
  ])('are kept when the file of a finished slice was %s: its line stays as it is', (_name, lose) => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    const line = summaryLine(repo, 'S1.md');
    expect(line).toMatch(
      /^- S1 ✅ \[passed\] first-title — 2 criteria met, passed after 1 fix round: \[S1\.md\]\([^()]*\)$/,
    );
    lose(join(folder(repo), 'S1.md'));
    for (const tier of ['standard', 'large']) {
      run(['set', 'tier', tier]);
      expect(lines(taskText(repo), '- S1 ')).toEqual([line]);
    }
    run(['reopen', 'test', 'one more case', '--slice', 'S1']);
    run(['mark', 'S1', 'todo']);
    expect(lines(taskText(repo), '- S1 ')).toEqual(['- S1 ⬜ [todo] first-title']);
  });
});

it('the whole branch keeps one line when its file was deleted and its next review passes', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  for (const slice of ['S1', 'S2']) run(['mark', slice, 'passed']);
  reviewed(run, 'pass', 'whole');
  rmSync(join(folder(repo), 'whole-branch.md'));
  run(['stage', 'build']);
  reviewed(run, 'pass', 'whole');
  summaryLine(repo, 'whole-branch.md');
});

it('a new title of a finished slice is also the heading of its file', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  firstSlicePassed(run);
  run(['edit', 'S1'], 'newer-title — AC1, AC2\n');
  expect(summaryLine(repo, 'S1.md')).toContain('newer-title — 2 criteria met');
  expect(lines(pieceText(repo, 'S1.md'), /^# /)).toEqual(['# S1: newer-title']);
});

describe('the Now line and the line of finished work give the same fix rounds', () => {
  const now = (repo: string) => nowLine(progressOf(taskText(repo)));

  it('after a scope change of a passed slice', () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    run(['add', 'scope-change'], 'siblings included\n');
    run(['reopen', 'plan', 'siblings included', '--slice', 'S1']);
    built(run, 'S1');
    passed(run, 'S1');
    built(run, 'S2');
    expect(now(repo)).toContain('slice 1 passed with no fix rounds');
    expect(summaryLine(repo, 'S1.md')).toContain('passed with no fix rounds');
  });

  it('after a scope change of another slice, which leaves the count of a passed one alone', () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    firstSlicePassed(run);
    built(run, 'S2');
    run(['add', 'scope-change'], 'the approach is wrong\n');
    run(['reopen', 'plan', 'the approach is wrong', '--slice', 'S2']);
    built(run, 'S2');
    expect(now(repo)).toContain('slice 1 passed after 1 fix round');
    expect(summaryLine(repo, 'S1.md')).toContain('passed after 1 fix round');
  });

  it('after a minor fix that failed once and a later whole-branch review', { timeout: 60_000 }, () => {
    const repo = plannedTask(LARGE_BODY);
    const run = runIn(repo);
    for (const slice of ['S1', 'S2']) run(['mark', slice, 'passed']);
    reviewed(run, 'pass', 'whole', ['minor', PICKED]);
    pickMinor(run, PICKED);
    for (const result of ['fail', 'pass'] as const) {
      run(['stage', 'build']);
      reviewed(run, result, 'whole');
    }
    const expectCounts = () => {
      run(['stage', 'done']);
      expect(now(repo)).toContain('whole branch passed with no fix rounds');
      expect(summaryLine(repo, 'whole-branch.md')).toContain('passed with no fix rounds');
      expect(summaryLine(repo, 'minor-fixes.md')).toContain('passed after 1 fix round');
    };
    expectCounts();
    run(['reopen', 'test', 'one more case']);
    run(['stage', 'build']);
    reviewed(run, 'pass', 'whole');
    expectCounts();
  });
});

it('whole-branch work stays out while a slice is redone and returns once that slice passed again', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  for (const slice of ['S1', 'S2']) run(['mark', slice, 'passed']);
  run(['stage', 'build']);
  reviewed(run, 'pass', 'whole', ...FIRST_FAIL);
  run(['reopen', 'test', 'one more case', '--slice', 'S1']);
  built(run, 'S1');
  expectParts(taskText(repo), ['first-item'], ['- whole R1: pass']);
  summaryLine(repo, 'whole-branch.md');

  passed(run, 'S1');
  expectParts(mainLog(repo), ['- whole R1: pass', 'first-finding'], ['- S1 R1: pass']);
  reviewed(run, 'pass', 'whole');
  expectParts(pieceText(repo, 'whole-branch.md'), ['- whole R1: pass', '- whole R2: pass']);
  expect(taskText(repo)).not.toContain('- whole R1: pass');
});

it('a replaced criterion leaves the main file with the one that replaced it', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  run(['add', 'ac', '--replaces', 'AC1'], 'newer-behavior\n');
  firstSlicePassed(run);
  expectParts(pieceText(repo, 'S1.md'), ['~~first-behavior~~', 'newer-behavior']);
  expectParts(taskText(repo), [], ['first-behavior', 'newer-behavior']);
  expect(summaryLine(repo, 'S1.md')).toContain('2 criteria met');
});

it('the findings of an earlier round of two slices are in the file of the first, and the line for them says so', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  built(run, 'S1', 'S2');
  reviewed(run, 'fail', 'S1,S2', ...FIRST_FAIL);
  run(['stage', 'build']);
  reviewed(run, 'fail', 'S1,S2');
  expect(pieceText(repo, 'S1.md')).toContain('first-finding');
  expect(lines(mainLog(repo), '](')).toEqual([expect.stringMatching(/^- Findings of S1,S2 R1: \[S1\.md\]/)]);
});

describe.each([
  ['a large task', LARGE_BODY, 'Slices', ['--slice', 'whole']],
  ['a task without slices', FLAT_BODY, 'Work items', []],
])('work items of %s after its minor fixes passed', (_name, body, section, flags) => {
  it('go above the minor fixes again, in the same order as in a single file', { timeout: 60_000 }, () => {
    const scope = flags.at(-1);
    const { folder: repo, oneFile, run, same } = bothTasks(body);
    if (scope) for (const slice of ['S1', 'S2']) run(['mark', slice, 'passed']);
    reviewed(run, 'pass', scope, ['minor', PICKED]);
    pickMinor(run, PICKED);
    run(['add', 'work-item', ...flags], 'minor-item\n');
    run(['stage', 'build']);
    reviewed(run, 'pass', scope);
    run(['reopen', 'test', 'one more case']);
    run(['add', 'work-item', ...flags], 'late-item\n');

    const items = lines(sectionOf(taskText(oneFile), section)!, /-item\b|^- (?:Minor|Whole)/).slice(-3);
    expectParts(items[0]!, ['late-item']);
    expect(items[1]).toBe('- Minor fixes');
    expectParts(items[2]!, ['minor-item']);
    expectParts(taskText(repo), ['late-item'], ['minor-item']);
    same('context', (r) => lw(r, ['context', 'reviewer']));
  });
});

it('log prints nothing for a part the review log does not hold', () => {
  const repo = plannedTask(LARGE_BODY);
  for (const part of [[], ['rounds'], ['minor'], ['sibling'], ['answer']]) expect(lw(repo, ['log', ...part])).toBe('');
});
