import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { TASK, refused, sectionOf, taskText, write } from './lw-write-helpers.js';
import { flatTask, slicedTask } from './work-items-fixtures.js';

const FLAT_ITEMS = ['- W1 ⬜ first [src/a.ts]', '- W2 ✅ second [src/b.ts]'];
const SLICES = [
  ['- S1 ⬜ [todo] first — AC1', '- W1 ⬜ first [src/a.ts]', '- W2 ✅ second [src/b.ts]'],
  ['- S2 ⬜ [todo] second — AC1', '- W3 ⬜ third [src/c.ts]'],
] as [string, ...string[]][];

const layouts = {
  flat: { start: () => flatTask(FLAT_ITEMS), section: 'Work items' },
  nested: { start: () => slicedTask(SLICES), section: 'Slices' },
};

describe.each(Object.entries(layouts))('work items in a task that is %s', (kind, { start, section }) => {
  const lines = (text: string) => sectionOf(text, section)!.split('\n');
  const item = (line: string) => (kind === 'flat' ? line : `  ${line}`);

  it('mark done sets the icon to done and leaves the other lines alone', () => {
    const { repo } = start();
    const before = lines(taskText(repo));
    const after = lines(write(repo, ['mark', 'W1', 'done']));
    expect(after).toEqual(before.map((l) => (l.includes('- W1 ') ? item('- W1 ✅ first [src/a.ts]') : l)));
  });

  it('mark todo sets the icon back to not done', () => {
    const { repo } = start();
    expect(lines(write(repo, ['mark', 'W2', 'todo']))).toContain(item('- W2 ⬜ second [src/b.ts]'));
  });

  it('mark refuses an item that is not in the file, with its own message', () => {
    const { repo } = start();
    refused(repo, ['mark', 'W9', 'done'], /W9 not found/);
  });

  it('edit replaces the text and keeps the not done icon and the position', () => {
    const { repo } = start();
    const position = lines(taskText(repo)).findIndex((l) => l.includes('- W1 '));
    const after = lines(write(repo, ['edit', 'W1'], 'reworded `x` with $& [src/z.ts]\n'));
    expect(after[position]).toBe(item('- W1 ⬜ reworded `x` with $& [src/z.ts]'));
  });

  it('edit keeps the done icon', () => {
    const { repo } = start();
    expect(lines(write(repo, ['edit', 'W2'], 'reworded\n'))).toContain(item('- W2 ✅ reworded'));
  });

  it('edit refuses an item that is not in the file, with its own message', () => {
    const { repo } = start();
    refused(repo, ['edit', 'W9'], /W9 not found/, 'text\n');
  });

  it('a forced restart of the same task keeps the items and their marks', () => {
    const { repo } = start();
    write(repo, ['mark', 'W1', 'done']);
    write(repo, ['mark', 'W2', 'todo']);
    const before = lines(taskText(repo));
    const r = runLw(repo, ['start', TASK, '--force', '--base', 'HEAD']);
    expect(r.code, r.stderr).toBe(0);
    const after = lines(taskText(repo));
    expect(after).toEqual(before);
    expect(after).toContain(item('- W1 ✅ first [src/a.ts]'));
    expect(after).toContain(item('- W2 ⬜ second [src/b.ts]'));
  });
});
