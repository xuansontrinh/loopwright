import { describe, expect, it } from 'vitest';
import { context } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { TAG_ICONS, taskText, write, writerTask } from './lw-write-helpers.js';
import { label, sectionLines } from './origin-label-fixtures.js';
import { nowOf } from './progress-trail-fixtures.js';
import { progressOf } from './task-file-fixtures.js';

const FROM = label('Tester', 'first plan');
const { asked, overridden, confirmed, todo, tested, passed } = TAG_ICONS;

/** A large task whose every entry was added with a label, and reviewed once since. */
function labelledTask(): string {
  const { repo } = writerTask(
    '## 🎯 Goal\n\nShip.\n\n## 🔁 Review log\n\n## ❓ Open questions\n\n- Old one? — pending\n',
  );
  const add = (input: string, ...args: string[]) => write(repo, ['add', ...args, '--from', 'Tester'], `${input}\n`);
  add('the choice\nrejected: the other, slower', 'decision', '--tag', 'asked');
  add('a fact', 'assumption', '--tag', 'confirmed');
  add('plain behavior', 'ac', '--interface', 'src/a.ts');
  add('broken behavior', 'ac', '--tag', 'repro');
  add('skills and docs — AC1, AC2', 'slice');
  add('second slice — AC2', 'slice');
  add('write it [src/a.ts]', 'work-item', '--slice', 'S1');
  add('Which cache?', 'question');
  write(repo, ['add', 'round', '--scope', 'S1'], 'fail — 1 blocking\n');
  expect(sectionLines(repo, 'Slices')).toEqual([
    `- S1 ${todo} [todo] ${FROM} skills and docs — AC1, AC2`,
    `  - W1 ${todo} ${FROM} write it [src/a.ts]`,
    `- S2 ${todo} [todo] ${FROM} second slice — AC2`,
  ]);
  return repo;
}

describe('an entry keeps its label', () => {
  it.each([
    ['decision', 'D1', 'Decisions', `- D1 ${asked} [asked] ${FROM} reworded`],
    ['assumption', 'A1', 'Assumptions', `- A1 ${confirmed} [confirmed] ${FROM} reworded`],
    ['criterion', 'AC1', 'Acceptance criteria', `- AC1 ${FROM} reworded`],
    ['tagged criterion', 'AC2', 'Acceptance criteria', `- AC2 [repro] ${FROM} reworded`],
    ['slice', 'S2', 'Slices', `- S2 ${todo} [todo] ${FROM} reworded`],
    ['work item', 'W1', 'Slices', `  - W1 ${todo} ${FROM} reworded`],
  ])('when a %s is reworded', (_name, id, section, expected) => {
    const repo = labelledTask();
    const before = sectionLines(repo, section);
    write(repo, ['edit', id], 'reworded\n');
    const after = sectionLines(repo, section);
    expect(after.filter((l) => !before.includes(l))).toEqual([expected]);
    expect(after).toHaveLength(before.length);
  });

  it.each([
    ['D1', 'overridden', 'Decisions', `- D1 ${overridden} [overridden] ${FROM} the choice`],
    ['A1', 'overridden', 'Assumptions', `- A1 ${overridden} [overridden] ${FROM} a fact`],
    ['AC1', 'regression', 'Acceptance criteria', `- AC1 [regression] ${FROM} plain behavior`],
    ['AC2', 'regression', 'Acceptance criteria', `- AC2 [regression] ${FROM} broken behavior`],
  ])('when %s gets the tag %s', (id, tag, section, expected) => {
    const repo = labelledTask();
    write(repo, ['edit', id, '--tag', tag]);
    expect(sectionLines(repo, section)).toContain(expected);
  });

  it('when tag, text and sub-lines change', () => {
    const repo = labelledTask();
    write(repo, ['edit', 'D1', '--tag', 'overridden'], 'reworded\n');
    write(repo, ['edit', 'D1', '--sub-lines'], 'rejected: a third, slower\n');
    expect(sectionLines(repo, 'Decisions')).toEqual([
      `- D1 ${overridden} [overridden] ${FROM} reworded`,
      '  - rejected: a third, slower',
    ]);
  });

  it('when a work item or slice is marked', () => {
    const repo = labelledTask();
    write(repo, ['mark', 'W1', 'done']);
    write(repo, ['mark', 'S1', 'tested']);
    expect(sectionLines(repo, 'Slices').slice(0, 2)).toEqual([
      `- S1 ${tested} [tested] ${FROM} skills and docs — AC1, AC2`,
      `  - W1 ${passed} ${FROM} write it [src/a.ts]`,
    ]);
    write(repo, ['mark', 'W1', 'todo']);
    write(repo, ['mark', 'S1', 'passed']);
    expect(sectionLines(repo, 'Slices').slice(0, 2)).toEqual([
      `- S1 ${passed} [passed] ${FROM} skills and docs — AC1, AC2`,
      `  - W1 ${todo} ${FROM} write it [src/a.ts]`,
    ]);
  });

  it('when a work item moves to another slice and to the whole branch', () => {
    const repo = labelledTask();
    write(repo, ['edit', 'W1', '--slice', 'S2'], 'reworded\n');
    expect(sectionLines(repo, 'Slices').slice(-2)).toEqual([
      `- S2 ${todo} [todo] ${FROM} second slice — AC2`,
      `  - W1 ${todo} ${FROM} reworded`,
    ]);
    write(repo, ['edit', 'W1', '--slice', 'whole']);
    expect(sectionLines(repo, 'Slices').slice(-2)).toEqual(['- Whole branch', `  - W1 ${todo} ${FROM} reworded`]);
  });

  it('with one icon per line when the stage changes', () => {
    const repo = labelledTask();
    const sections = ['Decisions', 'Assumptions', 'Acceptance criteria', 'Slices'];
    const before = sections.map((name) => sectionLines(repo, name));
    lw(repo, ['stage', 'test']);
    lw(repo, ['stage', 'build']);
    expect(sections.map((name) => sectionLines(repo, name))).toEqual(before);
  });
});

describe('readers of labelled entries', () => {
  it('an open question is resolved by its text without the label', () => {
    const repo = labelledTask();
    expect(sectionLines(repo, 'Open questions')).toEqual(['- Old one? — pending', `- ${FROM} Which cache? — pending`]);
    write(repo, ['add', 'decision', '--tag', 'asked', '--resolves', 'Which cache?'], 'the small one\n');
    expect(sectionLines(repo, 'Open questions')).toEqual(['- Old one? — pending']);
    write(repo, ['add', 'decision', '--tag', 'asked', '--resolves', 'Old one?'], 'yes\n');
    expect(taskText(repo)).not.toContain('— pending');
  });

  it('the progress lines show the slice title without the label', () => {
    const repo = labelledTask();
    lw(repo, ['stage', 'test']);
    const progress = progressOf(taskText(repo));
    expect(nowOf(progress)).toContain('slice 1 of 2 (skills and docs)**');
    expect(progress.join('\n')).not.toContain('[from');
  });

  it.each(['main', 'tester', 'implementer', 'reviewer'])(
    'the starting context of %s shows decisions and criteria without their labels',
    (role) => {
      const repo = labelledTask();
      write(repo, ['add', 'decision', '--tag', 'asked'], 'show [from Reviewer, after S2 R5] in the docs\n');
      lw(repo, ['stage', 'test']);
      const parts = context(repo, role).split(/^## /m);
      const part = (title: string) =>
        parts
          .find((p) => p.startsWith(`${title}\n`))!
          .trim()
          .split('\n\n')[1]!
          .split('\n');
      expect(part('Decisions')).toEqual([
        `- D1 ${asked} [asked] the choice`,
        `- D2 ${asked} [asked] show [from Reviewer, after S2 R5] in the docs`,
      ]);
      expect(part('Acceptance criteria')).toEqual([
        '- AC1 plain behavior',
        '  - interface: src/a.ts',
        '- AC2 [repro] broken behavior',
      ]);
    },
  );

  it('show prints an entry with its label', () => {
    expect(lw(labelledTask(), ['show', 'D1', 'AC2', 'W1']).trimEnd().split('\n')).toEqual([
      `- D1 ${asked} [asked] ${FROM} the choice`,
      '  - rejected: the other, slower',
      `- AC2 [repro] ${FROM} broken behavior`,
      `  - W1 ${todo} ${FROM} write it [src/a.ts]`,
    ]);
  });
});
