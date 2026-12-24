import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { lines } from '../helpers.js';
import { context, nextStep } from './context-fixtures.js';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { TASK, sectionOf, taskText } from './lw-write-helpers.js';
import { progressOf } from './task-file-fixtures.js';
import { folderOf, newTask } from './task-folder-fixtures.js';

const FOLDER = folderOf(TASK);

export const LARGE_BODY = `## 🎯 Goal

> Ship the widget.

## ⚖️ Decisions

- D1 🙋 [asked] whole-task-choice
- D2 🙋 [asked] first-slice-choice
  - reason: first-slice-reason
  - slice: S1
- D3 🙋 [asked] second-slice-choice
  - slice: S2

## 🧪 Acceptance criteria

- AC1 first-behavior
  - interface: src/one.ts
  - test: test/one.test.ts
- AC2 other-first-behavior
- AC3 second-behavior
  - interface: src/two.ts

## 🧩 Slices

- S1 ⬜ [todo] first-title — AC1, AC2
  - W1 ⬜ first-item [src/one.ts]
  - W2 ⬜ other-first-item
- S2 ⬜ [todo] second-title — AC3
  - W3 ⬜ second-item

## 🔁 Review log

## ❓ Open questions
`;

/** What only the first slice of `LARGE_BODY` has, apart from its line and its review rounds. */
export const FIRST_SLICE = ['first-behavior', 'src/one.ts', 'test/one.test.ts', 'first-item', 'other-first-item'];

export const FLAT_BODY = `## 🎯 Goal

> Ship the widget.

## ⚖️ Decisions

- D1 🙋 [asked] whole-task-choice

## 🧪 Acceptance criteria

- AC1 first-behavior
  - interface: src/one.ts
- AC2 other-first-behavior

## 🛠️ Work items

- W1 ⬜ first-item [src/one.ts]
- W2 ⬜ other-first-item

## 🔁 Review log

## ❓ Open questions
`;

export const FLAT_WORK = ['first-behavior', 'src/one.ts', 'first-item', 'other-first-item'];

/**
 * A confirmed task with `body`, in a main file with a folder. `oneFile` keeps it in a single file for good: without the
 * mark of a folder, and with a closed status, since a closed task never gets one.
 */
export function plannedTask(body: string, { oneFile = false } = {}): string {
  const repo = newTask();
  const head = taskText(repo)
    .split(/^## /m)[0]!
    .replace('plan: draft', 'plan: confirmed')
    .replace('tier: pending', `tier: ${body.includes('- S1 ') ? 'large' : 'standard'}`)
    .replace('fix-round cap: pending', 'fix-round cap: 3');
  const single = head.replace(/^<!-- loopwright: the folder .*\n\n/m, '').replace('status: active', 'status: stopped');
  expect(single).not.toContain('the folder');
  writeFileSync(join(repo, '.loopwright', TASK), (oneFile ? single : head) + body);
  return repo;
}

/** The text of the file `name` in the task's folder. */
export const pieceText = (repo: string, name: string): string => {
  expect(existsSync(join(repo, '.loopwright', FOLDER, name)), `${name} in the task's folder`).toBe(true);
  return taskText(repo, `${FOLDER}/${name}`);
};

/** The link the main file has to the file `name` in the task's folder. */
export const linkTo = (name: string) => `](${FOLDER.replace('tasks/', '')}/${name})`;

export const mainLog = (repo: string) => sectionOf(taskText(repo), 'Review log')!;

/** The one line outside the review log that links to the file of a finished piece of work. */
export function summaryLine(repo: string, name: string): string {
  const found = lines(taskText(repo).replace(mainLog(repo), ''), linkTo(name));
  expect(found, `summary lines for ${name}`).toHaveLength(1);
  return found[0]!;
}

/** Runs a state tool command and returns what it prints. */
export type Run = (args: string[], input?: string) => string;

export const runIn =
  (repo: string): Run =>
  (args, input) =>
    lw(repo, args, input);

type Entry = [type: 'finding' | 'sibling' | 'minor', text: string];

/** One review as the Review stage records it: the round, its findings, then the verdict. */
export function reviewed(run: Run, result: 'pass' | 'fail', scope: string | undefined, ...entries: Entry[]): void {
  run(['stage', 'review']);
  const { id } = JSON.parse(run(['add', 'round', ...(scope ? ['--scope', scope] : [])], `${result} — reviewed\n`));
  for (const [type, text] of entries) run(['add', type], `${text}\n`);
  run(['verdict', result, '--round', id.slice(1)]);
}

/** Takes slices through Test into Build. */
export function built(run: Run, ...slices: string[]): void {
  run(['stage', 'test']);
  for (const slice of slices) run(['mark', slice, 'tested']);
  run(['stage', 'build']);
}

export function passed(run: Run, slice: string, ...entries: Entry[]): void {
  reviewed(run, 'pass', slice, ...entries);
  run(['mark', slice, 'passed']);
}

export const FIRST_FAIL: Entry[] = [
  ['finding', 'src/one.ts:3: fix — first-finding'],
  ['minor', 'src/one.ts:9 — first-minor; proof'],
];

/** The first slice passes after one fix round. */
export function firstSlicePassed(run: Run): void {
  built(run, 'S1');
  reviewed(run, 'fail', 'S1', ...FIRST_FAIL);
  run(['stage', 'build']);
  passed(run, 'S1', ['minor', 'src/one.ts:12 — later-minor; proof']);
}

export function pickMinor(run: Run, text: string): void {
  run(['await-user', 'minor findings']);
  run(['resume']);
  run(['add', 'minor-answer'], `1 to fix\n${text}\n`);
}

const comparable = (repo: string, text: string) =>
  text.replaceAll(repo, 'REPO').replace('status: stopped', 'status: active');

const ROLES = [
  ['main'],
  ['tester'],
  ['implementer'],
  ['reviewer'],
  ['reviewer', '--pass', 'change'],
  ['reviewer', '--pass', 'second'],
];

/** The line that warns about the length of the main file, with the line break or blank line that sets it off. */
const LENGTH_WARNING = /\s*\n.*\b250\b.*/;

/**
 * One task in a main file with a folder and in a single file. `run` runs a command on both and expects the same output,
 * progress block (their lengths differ, so not the length warning) and, with `sameStep`, next step.
 */
export function bothTasks(body: string) {
  const repos = [plannedTask(body), plannedTask(body, { oneFile: true })] as const;
  const [folder, oneFile] = repos;
  const same = (what: string, read: (repo: string) => string) =>
    expect(comparable(folder, read(folder)), what).toBe(comparable(oneFile, read(oneFile)));
  const run: Run = (args, input) => {
    const [mine, single] = repos.map((repo) => {
      const r = runLw(repo, args, input);
      expect(r.code, `${args.join(' ')}: ${r.stderr}`).toBe(0);
      return r.stdout;
    });
    const what = args.join(' ');
    // The state holds times, commits and fingerprints of its own repository.
    if (args[0] === 'add') expect(mine, what).toBe(single);
    same(`progress after ${what}`, (repo) => progressOf(taskText(repo)).join('\n').replace(LENGTH_WARNING, ''));
    return mine!;
  };
  const sameStep = () => same('next step', (repo) => nextStep(repo)!);
  const sameContexts = () => {
    for (const role of ROLES) same(`context ${role.join(' ')}`, (repo) => context(repo, ...role));
  };
  return { folder, oneFile, run, same, sameStep, sameContexts };
}
