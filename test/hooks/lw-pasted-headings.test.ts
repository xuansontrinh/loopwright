import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUG_REPORT, ROOT_CAUSE, context, contextTask, expectParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { sectionOf } from './lw-write-helpers.js';
import { outsideQuotes, quotedPart } from './quoted-fixtures.js';
import { refusesWith } from './refusal-helpers.js';

const PASTED = [
  'Do it like the other task:',
  '',
  '## 🎯 Goal',
  '',
  '## ⚖️ Decisions',
  '',
  '- D1 🙋 [asked] pasted-choice',
  '  - replaces: D2',
  '- D50 ☑️ [batch-confirmed] pasted-other-choice',
  '',
  '## 🧪 Acceptance criteria',
  '',
  '- AC2 pasted-criterion',
  '- AC50 pasted-other-criterion',
  '',
  '## Slices',
  '',
  '- S2 ⬜ [todo] pasted-slice — AC50',
  '  - W3 ✅ pasted-done-item',
  '  - W50 ⬜ pasted-open-item',
  '',
  '## ❓ Open questions',
  '',
  '- pasted-question? — pending',
  '',
  '```md',
  '## 🔁 Review log',
  '- R9 S2: fail — pasted-round',
  '  - U9 src/a.ts:3: fix — pasted-finding',
  '```',
  '',
  'End of the paste.',
].join('\n');

const PRINTED = ['Goal', 'Bug report', 'Root cause'];
const SECTIONS = [...PRINTED, 'Evidence', 'Notes for Done'];
const pastedInto = (name: string) => `Pasted into ${name}.\n\n${PASTED}`;

/** A fix task with the look of a task file pasted into each of its free text sections. */
function pastedTask(stage: 'test' | 'build' | 'review') {
  const task = contextTask(stage, { fix: true });
  for (const name of SECTIONS) lw(task.repo, ['section', name, '--set'], `${pastedInto(name)}\n`);
  return task;
}

const currentGoal = (repo: string) =>
  JSON.parse(lw(repo, ['tasks'])).inProgress.find((t: { current: boolean }) => t.current).goal;

describe('text pasted with the headings and entries of a task file', () => {
  it.each([
    ['main', 'build', []],
    ['tester', 'test', []],
    ['implementer', 'build', []],
    ['reviewer', 'review', []],
    ['reviewer', 'review', ['--pass', 'change']],
    ['reviewer', 'review', ['--pass', 'second']],
  ] as const)('is printed whole for %s in %s %j and changes no entry', (role, stage, pass) => {
    const out = context(pastedTask(stage).repo, role, ...pass);
    for (const name of PRINTED) expect(quotedPart(out)).toContain(pastedInto(name));
    const own = outsideQuotes(out);
    expectParts(own, ['unlabeled-choice', 'second-slice-choice', 'second-slice-behavior'], ['pasted-']);
    expect(own).not.toMatch(/\b(D50|AC50|W50|R9|U9)\b/);
  });

  it('is never what show prints', () => {
    const { repo } = pastedTask('build');
    expectParts(
      lw(repo, ['show', 'D1', 'D2', 'AC2', 'S2', 'W3']),
      ['first-cache-choice', 'unlabeled-choice', 'second-slice-behavior', 'second-done-item', 'second-open-item'],
      ['pasted-'],
    );
  });

  it.each(['D50', 'AC50', 'W50', 'R9', 'U9'])('defines no %s', (id) => {
    refusesWith(pastedTask('build').repo, ['show', id], new RegExp(id));
  });

  it('receives nothing from the writer commands and gets no icon on its headings', () => {
    const { repo, file } = pastedTask('build');
    const texts = () => SECTIONS.map((name) => sectionOf(readFileSync(file, 'utf8'), name));
    const before = texts();
    const added = (args: string[], input: string) => JSON.parse(lw(repo, ['add', ...args], `${input}\n`)).id;

    expect(added(['decision', '--tag', 'asked'], 'added-choice')).toBe('D7');
    expect(added(['ac'], 'added-criterion')).toBe('AC5');
    expect(added(['work-item', '--slice', 'S2'], 'added-item')).toBe('W5');
    expect(added(['round', '--scope', 'S2'], 'fail — added-round')).toBe('R1');
    lw(repo, ['add', 'finding'], 'src/two.ts:1: fix — added-reason\n');
    lw(repo, ['add', 'question'], 'added-question?\n');
    lw(repo, ['edit', 'D2'], 'edited-choice\n');
    lw(repo, ['mark', 'W3', 'done']);

    expect(texts()).toEqual(before);
    expect(readFileSync(file, 'utf8')).toContain('\n> ## Slices\n');
    expectParts(lw(repo, ['show', 'D2', 'D7', 'AC5', 'W3', 'W5', 'R1']), [
      'edited-choice',
      'added-choice',
      'added-criterion',
      '✅ second-open-item',
      'added-item',
      'added-reason',
    ]);
    expectParts(outsideQuotes(context(repo, 'main')), ['added-question?'], ['pasted-']);
    refusesWith(repo, ['add', 'decision', '--tag', 'asked', '--replaces', 'D50'], /D50/, 'another-choice\n');
  });
});

describe('the goal that tasks returns', () => {
  const goal = `${PASTED}\n\n> a quoted line of the goal`;

  it('has no quote marks of its own', () => {
    const { repo } = contextTask('build');
    lw(repo, ['section', 'Goal', '--set'], `${goal}\n`);
    expect(currentGoal(repo)).toBe(goal);
  });

  it('has none for a stub in a new worktree either', () => {
    const { repo } = contextTask('build');
    lw(repo, ['worktree', 'next thing'], `${goal}\n`);
    expect(JSON.parse(lw(repo, ['tasks'])).proposed[0].goal).toBe(goal);
  });
});

describe('an older file with unquoted text', () => {
  it('is still read beside a section saved as a quote', () => {
    const { repo } = contextTask('build', { fix: true });
    lw(repo, ['section', 'Goal', '--set'], 'A new goal.\n');
    expectParts(context(repo, 'main'), ['> A new goal.', BUG_REPORT, ROOT_CAUSE]);
    expect(currentGoal(repo)).toBe('A new goal.');
  });
});
