import { expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { type Run, bothTasks, built, passed, pickMinor, pieceText, reviewed } from './finished-work-fixtures.js';
import { finding, verdictWith } from './lw-save-helpers.js';
import { taskText } from './lw-write-helpers.js';
import { wholeTask } from './task-folder-fixtures.js';

const SLICES = [1, 2, 3, 4];

/** The numbers of the entries slice `n` has when each slice has `count`. */
const numbers = (n: number, count: number) => Array.from({ length: count }, (_, i) => (n - 1) * count + i + 1);

const decision = (id: number, text: string, ...subLines: string[]) => [
  `- D${id} 🙋 [asked] ${text}-choice-${id}`,
  `  - reason: reason-${id}`,
  `  - rejected: option-${id}, because it is slow`,
  ...subLines.map((l) => `  - ${l}`),
];

/** A task of four slices, each with its own decisions, criteria and work items; over 1,000 lines. */
const longBody = () => `## 🎯 Goal

> Ship the widget.

## ⚖️ Decisions

${[
  ...SLICES.flatMap((n) => numbers(n, 45).flatMap((id) => decision(id, `slice-${n}`, `slice: S${n}`))),
  ...numbers(19, 10).flatMap((id) => decision(id, 'whole-task')),
].join('\n')}

## 🔎 Assumptions

- A1 ☑️ [confirmed] assumed-fact — evidence

## 🧪 Acceptance criteria

${SLICES.flatMap((n) =>
  numbers(n, 12).flatMap((id) => [
    `- AC${id} behavior-${id} of slice ${n}`,
    `  - interface: src/slice-${n}/part-${id}.ts`,
    `  - test: test/slice-${n}/part-${id}.test.ts`,
  ]),
).join('\n')}

## 🧩 Slices

${SLICES.flatMap((n) => [
  `- S${n} ⬜ [todo] title-${n} — ${numbers(n, 12)
    .map((id) => `AC${id}`)
    .join(', ')}`,
  ...numbers(n, 30).map((id) => `  - W${id} ${id % 10 ? '✅' : '⬜'} item-${id} [src/slice-${n}/part-${id}.ts]`),
]).join('\n')}

## 🔁 Review log

## ❓ Open questions

- pending-question? — pending
`;

const minorOf = (scope: string, k: number) => `src/${scope}/part-${k}.ts:${k} — minor-${k} of ${scope}; proof`;

/** A review that fails with an undecided finding the user wants fixed, saved as the Review stage does. */
function failedReview(run: Run, scope: string): void {
  const location = `src/${scope}/part-1.ts:3`;
  run(
    ['save', 'findings'],
    JSON.stringify(verdictWith([finding(`src/${scope}/a.ts:1`, scope)], [finding(location, 'x')])),
  );
  reviewed(run, 'fail', scope, ['finding', `${location}: fix — wanted in ${scope}`], ['minor', minorOf(scope, 1)]);
}

it(
  'every role gets the same from a long task before and after each move, and no line is lost',
  { timeout: 120_000 },
  () => {
    const { folder, oneFile, run, sameStep, sameContexts } = bothTasks(longBody());
    const headings = /^(?:#|- Whole branch$|- Minor fixes$)/;
    const expectUnchanged = () => {
      sameStep();
      sameContexts();
      const [, ...sections] = taskText(oneFile).split(/^(?=## )/m);
      const kept = wholeTask(folder);
      const lost = lines(sections.join(''), /\S/).filter((l) => !headings.test(l) && !kept.includes(l));
      expect(lost).toEqual([]);
    };
    expect(taskText(oneFile).split('\n').length).toBeGreaterThan(1000);

    for (const n of SLICES) {
      const slice = `S${n}`;
      built(run, slice);
      if (n % 2 === 0) {
        failedReview(run, slice);
        run(['stage', 'build']);
        expectUnchanged();
      }
      passed(run, slice, ['minor', minorOf(slice, 2)]);
      expectUnchanged();
      expect(pieceText(folder, `${slice}.md`)).toContain(`behavior-${numbers(n, 12)[0]} of slice ${n}`);
    }

    failedReview(run, 'whole');
    run(['add', 'work-item', '--slice', 'whole'], 'whole-item\n');
    run(['stage', 'build']);
    expectUnchanged();
    run(['mark', 'W121', 'done']);
    reviewed(run, 'pass', 'whole');
    expectUnchanged();
    expect(pieceText(folder, 'whole-branch.md')).toContain('whole-item');

    pickMinor(run, minorOf('S2', 1));
    run(['add', 'work-item', '--slice', 'whole'], 'minor-item\n');
    run(['stage', 'build']);
    expectUnchanged();
    run(['mark', 'W122', 'done']);
    reviewed(run, 'pass', 'whole');
    expectUnchanged();
    expect(pieceText(folder, 'minor-fixes.md')).toContain('minor-item');
  },
);
