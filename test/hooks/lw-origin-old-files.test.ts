import { describe, expect, it } from 'vitest';
import { lw } from './lw-save-helpers.js';
import { TAG_ICONS, layoutTask, startedTask, taskText, write } from './lw-write-helpers.js';
import { decisionLine, label, sectionLines } from './origin-label-fixtures.js';
import { nowOf } from './progress-trail-fixtures.js';
import { progressOf, withoutProgress } from './task-file-fixtures.js';

const OLD_BODY = `## 🎯 Goal

Ship.

## ⚖️ Decisions

- D1 🙋 [asked] an old choice
  - rejected: x, because y

## 🧪 Acceptance criteria

- AC1 1. old behavior
  - interface: src/a.ts

## 🧩 Slices

- S1 ✅ [passed] one — AC1
  - W1 ✅ 1. Parse the input [src/a.ts]
- S2 🧪 [tested] two — AC1
  - W2 ⬜ 2. Write the output [src/b.ts]
  - W3 ⬜ R5 U1: fix the parser [src/a.ts]
  - W4 ⬜ Deviation: keep the old name [src/c.ts]

## 🔁 Review log

- R1 S1: pass — 0 blocking
- R5 S2: fail — 1 blocking
  - U1 src/a.ts:1: fix — one

## ❓ Open questions

- Which cache? — pending
`;

/** A task file from before labels, in Build, that has gained one labelled decision since. */
function oldTask(): string {
  const { repo } = startedTask(layoutTask({ settings: { tier: 'large' }, body: OLD_BODY }));
  lw(repo, ['stage', 'build']);
  const before = withoutProgress(taskText(repo));
  const line = `- D2 ${TAG_ICONS.asked} [asked] ${label('User', 'after S2 R5')} the choice`;
  expect(decisionLine(repo, '--from', 'User')).toBe(line);
  expect(withoutProgress(taskText(repo)).replace(`${line}\n`, '')).toBe(before);
  return repo;
}

/** The lines a command took out of a section and the ones it put in. */
function changed(repo: string, section: string, args: string[], input?: string) {
  const before = sectionLines(repo, section);
  write(repo, args, input);
  const after = sectionLines(repo, section);
  return [before.filter((l) => !after.includes(l)), after.filter((l) => !before.includes(l))];
}

describe('a task file from before labels', () => {
  it('marks a work item that starts with a typed label', () => {
    expect(changed(oldTask(), 'Slices', ['mark', 'W2', 'done'])).toEqual([
      ['  - W2 ⬜ 2. Write the output [src/b.ts]'],
      ['  - W2 ✅ 2. Write the output [src/b.ts]'],
    ]);
  });

  it('marks a slice', () => {
    expect(changed(oldTask(), 'Slices', ['mark', 'S2', 'passed'])).toEqual([
      ['- S2 🧪 [tested] two — AC1'],
      ['- S2 ✅ [passed] two — AC1'],
    ]);
  });

  it.each([
    ['W4', 'Slices', '  - W4 ⬜ Deviation: keep the old name [src/c.ts]', '  - W4 ⬜ reworded'],
    ['D1', 'Decisions', '- D1 🙋 [asked] an old choice', '- D1 🙋 [asked] reworded'],
    ['AC1', 'Acceptance criteria', '- AC1 1. old behavior', '- AC1 reworded'],
  ])('rewords %s without giving it a label', (id, section, old, next) => {
    expect(changed(oldTask(), section, ['edit', id], 'reworded\n')).toEqual([[old], [next]]);
  });

  it('retags an entry that starts with a typed label and keeps its text', () => {
    expect(changed(oldTask(), 'Acceptance criteria', ['edit', 'AC1', '--tag', 'regression'])).toEqual([
      ['- AC1 1. old behavior'],
      ['- AC1 [regression] 1. old behavior'],
    ]);
  });

  it('moves a work item that starts with a typed label', () => {
    const repo = oldTask();
    write(repo, ['edit', 'W3', '--slice', 'whole']);
    expect(sectionLines(repo, 'Slices').slice(-2)).toEqual([
      '- Whole branch',
      '  - W3 ⬜ R5 U1: fix the parser [src/a.ts]',
    ]);
  });

  it('resolves an open question', () => {
    const repo = oldTask();
    write(repo, ['add', 'assumption', '--tag', 'confirmed', '--resolves', 'Which cache?'], 'the small one\n');
    expect(taskText(repo)).not.toContain('Which cache?');
  });

  it('shows an entry as it was written', () => {
    expect(lw(oldTask(), ['show', 'D1', 'W3', 'R5']).trimEnd().split('\n')).toEqual([
      '- D1 🙋 [asked] an old choice',
      '  - rejected: x, because y',
      '  - W3 ⬜ R5 U1: fix the parser [src/a.ts]',
      '- R5 S2: fail — 1 blocking',
      '  - U1 src/a.ts:1: fix — one',
    ]);
  });

  it('counts its work items and fix rounds together with new ones', () => {
    const repo = oldTask();
    write(repo, ['add', 'work-item', '--slice', 'S2', '--from', 'Reviewer'], 'fix the new problem\n');
    write(repo, ['mark', 'W2', 'done']);
    write(repo, ['mark', 'W5', 'done']);
    write(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking\n');
    const now = nowOf(progressOf(taskText(repo)));
    expect(now).toContain('2 of 4 work items done in this slice');
    expect(now).toContain('fix round 2 of 3');
  });
});
