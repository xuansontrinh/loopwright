import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { context, expectParts } from './context-fixtures.js';
import {
  FLAT_BODY,
  FLAT_WORK,
  type Run,
  built,
  passed,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
} from './finished-work-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { TASK, taskText } from './lw-write-helpers.js';
import { withoutProgress } from './task-file-fixtures.js';
import { decide, folderOf, listed, mainDetails } from './task-folder-fixtures.js';

const LONG = { timeout: 60_000 };

const DETAILS = ['old-reason', 'kept-reason', 'kept-option', 'open-reason'];
const FIRST_SLICE = ['first-behavior', 'src/one.ts', 'first-item', 'first-finding', 'first-minor', 'S1 R2: pass'];
const SECOND_SLICE = ['second-behavior', 'src/two.ts', 'second-item'];
const OPEN = ['kept-choice', 'open-choice', 'third-behavior', 'third-item'];

/** Three slices, the first one reviewed and passed by an older version. */
const HALF_DONE = `## 🎯 Goal

> Ship the widget.

## ⚖️ Decisions

- D1 ❌ [asked] ~~old-choice~~ (replaced by D2)
  - reason: old-reason
- D2 🙋 [asked] kept-choice
  - rejected: kept-option, because it is slow
  - reason: kept-reason
  - replaces: D1
- D3 🙋 [asked] first-slice-choice
  - slice: S1
- D4 🙋 [asked] open-choice
  - reason: open-reason
  - slice: S3

## 🧪 Acceptance criteria

- AC1 first-behavior
  - interface: src/one.ts
- AC2 second-behavior
  - interface: src/two.ts
- AC3 third-behavior

## 🧩 Slices

- S1 ✅ [passed] first-title — AC1
  - W1 ✅ first-item
- S2 ⬜ [todo] second-title — AC2
  - W2 ⬜ second-item
- S3 ⬜ [todo] third-title — AC3
  - W3 ⬜ third-item

## 🔁 Review log

- R1 S1: fail — reviewed
  - U1 src/first.ts:3: fix — first-finding
- S1 R2: pass — reviewed
  - Minor src/first.ts:9 — first-minor; proof

## ❓ Open questions
`;

/** An active task whose file an older version wrote: no mark of a folder, and no folder. */
function startedTask(body: string): string {
  const repo = plannedTask(body, { oneFile: true });
  lw(repo, ['set', 'status', 'active']);
  return repo;
}

const mainFile = (repo: string) => join(repo, '.loopwright', TASK);
const folder = (repo: string) => folderOf(mainFile(repo));

function expectOneFile(repo: string, ...parts: string[]): void {
  expect(existsSync(folder(repo)), 'a folder for the task').toBe(false);
  expectParts(taskText(repo), parts);
}

/** Records a passing round of `scope` up to its verdict; returns the main file as it was before the verdict. */
function passingVerdict(repo: string, scope?: string): string {
  lw(repo, ['stage', 'review']);
  const { id } = JSON.parse(lw(repo, ['add', 'round', ...(scope ? ['--scope', scope] : [])], 'pass — reviewed\n'));
  const before = taskText(repo);
  lw(repo, ['verdict', 'pass', '--round', id.slice(1)]);
  return before;
}

/** The files of the folder: full copies of `original`, whatever their progress block says, and the others. */
function filesOf(repo: string, original: string): { copies: string[]; others: string } {
  expect(existsSync(folder(repo)), 'a folder for the task').toBe(true);
  const texts = readdirSync(folder(repo)).map((name) => readFileSync(join(folder(repo), name), 'utf8'));
  const isCopy = (text: string) => withoutProgress(text) === withoutProgress(original);
  return { copies: texts.filter(isCopy), others: texts.filter((text) => !isCopy(text)).join('\n') };
}

function expectSwitched(repo: string, original: string): void {
  const { copies, others } = filesOf(repo, original);
  expect(copies, 'full copies of the old file').not.toEqual([]);
  expectParts(taskText(repo), OPEN, [...DETAILS, ...FIRST_SLICE, ...SECOND_SLICE, 'old-choice', 'first-slice-choice']);
  expect(mainDetails(repo)).toEqual([]);
  expectParts(pieceText(repo, 'S1.md'), FIRST_SLICE);
  expectParts(pieceText(repo, 'S2.md'), SECOND_SLICE);
  for (const part of [...DETAILS, 'first-behavior', 'first-item', 'first-finding', 'second-behavior', 'second-item'])
    expect(lines(others, part), part).toHaveLength(1);
}

describe('a task started by an older version', () => {
  it('stays in one file through edits and a failed review, until a review passes', LONG, () => {
    const repo = startedTask(HALF_DONE);
    const run = runIn(repo);
    built(run, 'S2');
    decide(repo, 'late-choice\nreason: late-reason\n');
    reviewed(run, 'fail', 'S2', ['finding', 'src/second.ts:3: fix — second-finding']);
    run(['stage', 'build']);
    expectOneFile(repo, ...DETAILS, ...FIRST_SLICE, ...SECOND_SLICE, '  - reason: late-reason', 'second-finding');

    passed(run, 'S2');
    expectParts(pieceText(repo, 'S2.md'), ['second-finding']);
    expectParts(taskText(repo), ['late-choice'], ['late-reason', 'second-finding']);
  });

  it.each([
    ['LF', HALF_DONE],
    ['CRLF', HALF_DONE.replaceAll('\n', '\r\n')],
  ])('has a full copy, and everything finished moved out, after a passing review (%s)', LONG, (_name, body) => {
    const repo = startedTask(body);
    built(runIn(repo), 'S2');
    const original = passingVerdict(repo, 'S2');
    lw(repo, ['mark', 'S2', 'passed']);
    expectSwitched(repo, original);
  });

  it('keeps the copy as it is when later reviews pass', LONG, () => {
    const repo = startedTask(HALF_DONE);
    const run = runIn(repo);
    built(run, 'S2');
    const original = passingVerdict(repo, 'S2');
    run(['mark', 'S2', 'passed']);
    const { copies } = filesOf(repo, original);
    expect(copies).not.toEqual([]);

    built(run, 'S3');
    passed(run, 'S3');
    reviewed(run, 'pass', 'whole');
    pieceText(repo, 'whole-branch.md');
    expect(filesOf(repo, original).copies).toEqual(copies);
  });

  it('loses nothing when the command stops before it writes the main file, and the next one finishes', LONG, () => {
    const repo = startedTask(HALF_DONE);
    built(runIn(repo), 'S2');
    const original = passingVerdict(repo, 'S2');
    writeFileSync(mainFile(repo), original);
    lw(repo, ['mark', 'S2', 'passed']);
    expectSwitched(repo, original);
  });

  it('gives every role the same after the switch as a task that had its folder from the start', LONG, () => {
    const repos = [startedTask(HALF_DONE), plannedTask(HALF_DONE)] as const;
    for (const repo of repos) {
      const run = runIn(repo);
      built(run, 'S2');
      passed(run, 'S2');
      pieceText(repo, 'S1.md');
    }
    for (const args of [['main'], ['tester'], ['implementer'], ['reviewer'], ['reviewer', '--pass', 'second']]) {
      const [started, fresh] = repos.map((repo) => context(repo, ...args).replaceAll(repo, 'REPO'));
      expect(started, args.join(' ')).toBe(fresh);
    }
    const [started, fresh] = repos.map((repo) => lw(repo, ['log']));
    expect(started).toBe(fresh);
  });

  it('without slices has a full copy and its work in task.md after a passing review', () => {
    const repo = startedTask(
      FLAT_BODY.replace('whole-task-choice', 'whole-task-choice\n  - reason: whole-task-reason'),
    );
    for (const stage of ['test', 'build']) lw(repo, ['stage', stage]);
    const original = passingVerdict(repo);
    expect(filesOf(repo, original).copies).not.toEqual([]);
    expectParts(pieceText(repo, 'task.md'), FLAT_WORK);
    expectParts(taskText(repo), ['whole-task-choice'], [...FLAT_WORK, 'whole-task-reason']);
    expectParts(taskText(repo, `${folderOf(TASK)}/decisions.md`), ['whole-task-reason']);
  });

  it('moves work that passed before the switch when its minor fixes pass', () => {
    const minor = 'src/one.ts:9 — first-minor; proof';
    const log = `- R1: pass — reviewed\n  - Minor ${minor}\n- Minor findings answered: 1 to fix\n  - ${minor}`;
    const repo = startedTask(FLAT_BODY.replace('Review log\n', `Review log\n\n${log}\n`));
    const run = runIn(repo);
    run(['add', 'work-item'], 'minor-item\n');
    run(['stage', 'build']);
    reviewed(run, 'pass', undefined);
    expectParts(pieceText(repo, 'task.md'), [...FLAT_WORK, 'R1: pass']);
    expectParts(pieceText(repo, 'minor-fixes.md'), ['minor-item', 'R2: pass']);
    expectParts(taskText(repo), ['whole-task-choice'], [...FLAT_WORK, 'minor-item', 'first-minor']);
  });
});

describe('a closed task of an older version', () => {
  /** Every kind of command that writes the active task's file, with a passing review and a go-back. */
  function everyWriter(run: Run): void {
    run(['add', 'decision', '--tag', 'asked'], 'late-choice\nreason: late-reason\n');
    run(['edit', 'D2', '--tag', 'overridden']);
    run(['section', 'Goal', '--append'], 'More.\n');
    run(['mark', 'W2', 'done']);
    run(['await-user', 'a question']);
    run(['resume']);
    passed(run, 'S2');
    run(['reopen', 'test', 'one more case', '--slice', 'S2']);
    built(run, 'S2');
    passed(run, 'S2');
  }

  it.each(['done', 'stopped', 'dropped', 'moved'])(
    'stays in one file with status %s, and switches only once it is active again',
    LONG,
    (status) => {
      const repo = startedTask(HALF_DONE);
      const run = runIn(repo);
      built(run, 'S2');
      run(['set', 'status', status]);
      everyWriter(run);
      expectOneFile(repo, ...DETAILS, ...FIRST_SLICE, ...SECOND_SLICE, '  - reason: late-reason');
      expect(listed(taskText(repo), 'D1')).toHaveLength(1);

      run(['set', 'status', 'active']);
      built(run, 'S3');
      passed(run, 'S3');
      expectParts(pieceText(repo, 'S1.md'), FIRST_SLICE);
    },
  );

  it('stays in one file when it is closed and edited by name afterwards, unlike one still in work', LONG, () => {
    const [closed, open] = [startedTask(FLAT_BODY), startedTask(FLAT_BODY)];
    lw(closed, ['set', 'status', 'done']);
    for (const repo of [closed, open]) {
      for (const stage of ['test', 'build']) lw(repo, ['stage', stage]);
      reviewed(runIn(repo), 'pass', undefined);
    }
    lw(closed, ['done']);
    lw(closed, ['add', 'followup', '--file', TASK], 'later-work\n');
    decide(closed, 'late-choice\nreason: late-reason\n', '--file', TASK);
    expectOneFile(closed, ...FLAT_WORK, 'later-work', '  - reason: late-reason');
    expectParts(pieceText(open, 'task.md'), FLAT_WORK);
  });
});
