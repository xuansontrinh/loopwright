import { describe, expect, it } from 'vitest';
import { sectionOf, write } from './lw-write-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'first plan');

const DECOYS = ['- D7 stray', '- AC7 stray', '- S7 stray', '- W7 stray'].join('\n');

const BODY = `## 🎯 Goal

Ship.

## 🐞 Bug report

${DECOYS}

## ⚖️ Decisions

- D1 🙋 [asked] first

## 🔎 Assumptions

## 🧪 Acceptance criteria

- AC1 first behavior

## 🧩 Slices

- S1 ⬜ [todo] one — AC1
  - W1 ⬜ item

## 🔁 Review log

## ❓ Open questions

${DECOYS}
`;

const LEDGER = Array.from(
  { length: 9 },
  (_, i) => `- A${i + 1} [${i % 2 ? 'low' : 'high'}] question ${i + 1} — pending`,
);

const task = (body = BODY) => startedTask(layoutTask({ settings: { plan: 'draft', tier: 'large' }, body }));

describe('numbering a new entry', () => {
  it('counts only the assumptions, not the ledger questions it resolves', () => {
    const body = BODY.replace('## ❓ Open questions\n', `## ❓ Open questions\n\n${LEDGER.join('\n')}\n`);
    const { repo } = task(body);
    const text = write(
      repo,
      ['add', 'assumption', '--tag', 'confirmed', '--resolves', 'A1 [high] question 1'],
      'a fact — evidence\n',
    );
    expect(sectionOf(text, 'Assumptions')).toBe(`- A1 ☑️ [confirmed] ${FROM} a fact — evidence`);
  });

  it.each([
    ['decision', ['--tag', 'asked'], 'Decisions', `- D2 🙋 [asked] ${FROM} next`],
    ['ac', [], 'Acceptance criteria', `- AC2 ${FROM} next`],
    ['slice', [], 'Slices', `- S2 ⬜ [todo] ${FROM} next`],
  ])('a new %s follows the highest one in its own section', (type, flags, section, line) => {
    const { repo } = task();
    expect(sectionOf(write(repo, ['add', type, ...flags], 'next\n'), section)!.split('\n')).toContain(line);
  });

  it('a new work item follows the highest one under the slices', () => {
    const { repo } = task();
    expect(sectionOf(write(repo, ['add', 'work-item', '--slice', 'S1'], 'next\n'), 'Slices')!.split('\n')).toContain(
      `  - W2 ⬜ ${FROM} next`,
    );
  });
});
