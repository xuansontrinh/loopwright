import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { headingsOf, sectionOf, taskText, write } from './lw-write-helpers.js';
import { WORK_ITEMS_HEADING, flatTask, slicedTask } from './work-items-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'first plan');

const addItem = (repo: string, text: string, ...flags: string[]) => write(repo, ['add', 'work-item', ...flags], text);

/** The command refuses with a message of its own: an unknown entry type also exits 1 and writes nothing. */
function refusedByCommand(repo: string, args: string[], message: RegExp): void {
  const before = taskText(repo);
  const r = runLw(repo, args, 'text\n');
  expect(r.code).toBe(1);
  expect(r.stderr).toMatch(message);
  expect(r.stderr).not.toMatch(/unknown entry type/);
  expect(taskText(repo)).toBe(before);
}

describe('add work-item in a task without slices', () => {
  it('creates the Work items section right after the acceptance criteria on first use', () => {
    const { repo } = flatTask();
    const text = addItem(repo, 'Add the parser [src/parser.ts]\n');
    expect(headingsOf(text)).toEqual([
      '🎯 Goal',
      '⚖️ Decisions',
      '🧪 Acceptance criteria',
      WORK_ITEMS_HEADING,
      '🔁 Review log',
      '❓ Open questions',
    ]);
    expect(sectionOf(text, 'Work items')).toBe(`- W1 ⬜ ${FROM} Add the parser [src/parser.ts]`);
  });

  it('appends after the earlier items with the next number', () => {
    const { repo } = flatTask(['- W1 ✅ first [src/a.ts]', '- W2 ⬜ second [src/b.ts]']);
    expect(sectionOf(addItem(repo, 'third [src/c.ts]\n'), 'Work items')).toBe(
      ['- W1 ✅ first [src/a.ts]', '- W2 ⬜ second [src/b.ts]', `- W3 ⬜ ${FROM} third [src/c.ts]`].join('\n'),
    );
  });

  it('continues from the highest number in the file, not from the count', () => {
    const { repo } = flatTask(['- W2 ✅ first', '- W7 ⬜ second']);
    expect(sectionOf(addItem(repo, 'third\n'), 'Work items')!.split('\n').at(-1)).toBe(`- W8 ⬜ ${FROM} third`);
  });

  it('keeps backticks and dollar signs as written', () => {
    const { repo } = flatTask();
    const text = addItem(repo, 'use `$&` and $1 and $$ as is\n');
    expect(sectionOf(text, 'Work items')).toBe(`- W1 ⬜ ${FROM} use \`$&\` and $1 and $$ as is`);
  });

  it('refuses a slice that the task does not have, with its own message', () => {
    const { repo } = flatTask();
    refusedByCommand(repo, ['add', 'work-item', '--slice', 'S1'], /S1/);
  });
});

describe('add work-item in a task with slices', () => {
  const SLICES = [
    ['- S1 ⬜ [todo] first — AC1', '- W1 ✅ a', '- W2 ⬜ b'],
    ['- S2 ⬜ [todo] second — AC1', '- W3 ⬜ c'],
  ] as [string, ...string[]][];

  it('puts the item under its slice after that slice earlier items, numbered across slices', () => {
    const { repo } = slicedTask(SLICES);
    expect(sectionOf(addItem(repo, 'new [src/n.ts]\n', '--slice', 'S1'), 'Slices')).toBe(
      [
        '- S1 ⬜ [todo] first — AC1',
        '  - W1 ✅ a',
        '  - W2 ⬜ b',
        `  - W4 ⬜ ${FROM} new [src/n.ts]`,
        '- S2 ⬜ [todo] second — AC1',
        '  - W3 ⬜ c',
      ].join('\n'),
    );
  });

  it('adds a first item to a slice that has none and to the last slice', () => {
    const { repo } = slicedTask();
    addItem(repo, 'second slice work\n', '--slice', 'S2');
    expect(sectionOf(addItem(repo, 'first slice work\n', '--slice', 'S1'), 'Slices')).toBe(
      [
        '- S1 ⬜ [todo] first — AC1',
        `  - W2 ⬜ ${FROM} first slice work`,
        '- S2 ⬜ [todo] second — AC1',
        `  - W1 ⬜ ${FROM} second slice work`,
      ].join('\n'),
    );
  });

  it('does not create a Work items section', () => {
    const { repo } = slicedTask();
    expect(headingsOf(addItem(repo, 'text\n', '--slice', 'S1'))).not.toContain(WORK_ITEMS_HEADING);
  });

  it('refuses an item without a slice, with its own message', () => {
    const { repo } = slicedTask(SLICES);
    refusedByCommand(repo, ['add', 'work-item'], /--slice/);
  });

  it('refuses an unknown slice, with its own message', () => {
    const { repo } = slicedTask(SLICES);
    refusedByCommand(repo, ['add', 'work-item', '--slice', 'S9'], /S9/);
  });
});
