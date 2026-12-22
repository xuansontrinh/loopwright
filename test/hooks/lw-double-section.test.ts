import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { GOAL, context, contextTask } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { restore } from './restore-helpers.js';

const AGAIN = {
  Goal: '## Goal\n\ntyped-by-hand',
  Decisions: '## Decisions\n\n- D7 🙋 [asked] typed-by-hand',
  'Acceptance criteria': '## 🧪 Acceptance criteria\n\n- AC9 typed-by-hand',
  'Notes for Done': '## 🗒️ Notes for Done\n\n- typed-by-hand',
};

const SAYS_TWICE = /\btwice\b|\btwo\b|\bsecond\b|more than once|duplicat|repeated|\b2 times\b/i;

/** The lines ahead of the goal that say the section `name` is there twice. */
function warnings(text: string, name: string): string[] {
  const goal = text.indexOf(GOAL[0]!);
  expect(goal).toBeGreaterThan(-1);
  return lines(text.slice(0, goal), SAYS_TWICE, name);
}

type Stage = Parameters<typeof contextTask>[0];

/** A task file that holds the section `name` a second time, typed in by hand. */
function doubled(stage: Stage, name: keyof typeof AGAIN, goal?: string): string {
  const { repo, file } = contextTask(stage, { goal });
  appendFileSync(file, `\n${AGAIN[name]}\n`);
  return repo;
}

describe('a task file that holds a section twice', () => {
  it.each(Object.keys(AGAIN) as (keyof typeof AGAIN)[])('is reported for %s by name', (name) => {
    expect(warnings(context(doubled('build', name), 'main'), name)).not.toEqual([]);
  });

  it.each([
    ['tester', 'test', []],
    ['implementer', 'build', []],
    ['reviewer', 'review', []],
    ['reviewer', 'review', ['--pass', 'change']],
    ['reviewer', 'review', ['--pass', 'second']],
  ] as const)('is reported to %s in %s %j', (role, stage, pass) => {
    expect(warnings(context(doubled(stage, 'Decisions'), role, ...pass), 'Decisions')).not.toEqual([]);
  });

  it.each(['claude', 'codex'] as const)('is reported after compaction (%s)', (tool) => {
    expect(warnings(restore(doubled('build', 'Decisions'), tool), 'Decisions')).not.toEqual([]);
  });

  it.each(['claude', 'codex'] as const)('is reported after compaction when the context is cut (%s)', (tool) => {
    const goal = `${GOAL[0]}\n${'It must also work offline.\n'.repeat(800)}`;
    expect(warnings(restore(doubled('build', 'Decisions', goal), tool), 'Decisions')).not.toEqual([]);
  });

  it('is not reported for a heading quoted inside the goal', () => {
    const { repo, file } = contextTask('build');
    lw(repo, ['section', 'Goal', '--set'], `${GOAL[0]}\n\n## 🧪 Acceptance criteria\n`);
    appendFileSync(file, `\n${AGAIN.Decisions}\n`);
    const out = context(repo, 'main');
    expect(warnings(out, 'Decisions')).not.toEqual([]);
    expect(lines(out, SAYS_TWICE, 'Acceptance criteria')).toEqual([]);
  });
});
