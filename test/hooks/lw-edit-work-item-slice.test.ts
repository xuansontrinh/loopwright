import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { refused, sectionOf, write } from './lw-write-helpers.js';
import { flatTask, slicedTask } from './work-items-fixtures.js';

const slicesOf = (text: string) => sectionOf(text, 'Slices')!.split('\n');

const twoSlicesWithItems = () =>
  slicedTask([
    ['- S1 ⬜ [todo] first — AC1', '- W1 ⬜ move me [src/a.ts]', '- W2 ⬜ stays'],
    ['- S2 ⬜ [todo] second — AC1', '- W3 ⬜ already there'],
  ]);

const refusedWithOwnMessage = (repo: string, args: string[], message: RegExp, input?: string) => {
  refused(repo, args, message, input);
  expect(runLw(repo, args, input).stderr).not.toMatch(/unused/);
};

describe('edit W<n> --slice', () => {
  it('moves the item to the end of another slice, keeping its number and text', () => {
    const { repo } = twoSlicesWithItems();
    expect(slicesOf(write(repo, ['edit', 'W1', '--slice', 'S2']))).toEqual([
      '- S1 ⬜ [todo] first — AC1',
      '  - W2 ⬜ stays',
      '- S2 ⬜ [todo] second — AC1',
      '  - W3 ⬜ already there',
      '  - W1 ⬜ move me [src/a.ts]',
    ]);
  });

  it('moves the item to a slice that has no items yet', () => {
    const { repo } = slicedTask([['- S1 ⬜ [todo] first — AC1', '- W1 ⬜ lone'], ['- S2 ⬜ [todo] second — AC1']]);
    expect(slicesOf(write(repo, ['edit', 'W1', '--slice', 'S2']))).toEqual([
      '- S1 ⬜ [todo] first — AC1',
      '- S2 ⬜ [todo] second — AC1',
      '  - W1 ⬜ lone',
    ]);
  });

  it('moves the item under the Whole branch line, creating it after the last slice', () => {
    const { repo } = twoSlicesWithItems();
    expect(slicesOf(write(repo, ['edit', 'W1', '--slice', 'whole']))).toEqual([
      '- S1 ⬜ [todo] first — AC1',
      '  - W2 ⬜ stays',
      '- S2 ⬜ [todo] second — AC1',
      '  - W3 ⬜ already there',
      '- Whole branch',
      '  - W1 ⬜ move me [src/a.ts]',
    ]);
  });

  it('moves an item out of the Whole branch line into a slice and keeps the empty line', () => {
    const { repo } = twoSlicesWithItems();
    write(repo, ['edit', 'W1', '--slice', 'whole']);
    expect(slicesOf(write(repo, ['edit', 'W1', '--slice', 'S1']))).toEqual([
      '- S1 ⬜ [todo] first — AC1',
      '  - W2 ⬜ stays',
      '  - W1 ⬜ move me [src/a.ts]',
      '- S2 ⬜ [todo] second — AC1',
      '  - W3 ⬜ already there',
      '- Whole branch',
    ]);
  });

  it('keeps a done item done and takes new text from stdin in the same call', () => {
    const { repo } = slicedTask([['- S1 ⬜ [todo] first — AC1', '- W1 ✅ old text'], ['- S2 ⬜ [todo] second — AC1']]);
    expect(slicesOf(write(repo, ['edit', 'W1', '--slice', 'S2'], 'new text [src/n.ts]\n'))).toEqual([
      '- S1 ⬜ [todo] first — AC1',
      '- S2 ⬜ [todo] second — AC1',
      '  - W1 ✅ new text [src/n.ts]',
    ]);
  });

  it('moves between slices whatever state the slices are in', () => {
    const { repo } = slicedTask([['- S1 ✅ [passed] first — AC1', '- W1 ✅ done'], ['- S2 ⬜ [todo] second — AC1']]);
    expect(slicesOf(write(repo, ['edit', 'W1', '--slice', 'S2']))).toEqual([
      '- S1 ✅ [passed] first — AC1',
      '- S2 ⬜ [todo] second — AC1',
      '  - W1 ✅ done',
    ]);
  });
});

describe('edit --slice refusals', () => {
  it('is refused in a task without slices', () => {
    const { repo } = flatTask(['- W1 ⬜ text']);
    refusedWithOwnMessage(repo, ['edit', 'W1', '--slice', 'S1'], /no slices/i);
  });

  it('is refused for a slice that does not exist', () => {
    const { repo } = twoSlicesWithItems();
    refusedWithOwnMessage(repo, ['edit', 'W1', '--slice', 'S9'], /S9/);
  });

  it('is refused for the slice the item is already under', () => {
    const { repo } = twoSlicesWithItems();
    refusedWithOwnMessage(repo, ['edit', 'W1', '--slice', 'S1'], /already/i);
  });

  it('is refused for the Whole branch line the item is already under', () => {
    const { repo } = twoSlicesWithItems();
    write(repo, ['edit', 'W1', '--slice', 'whole']);
    refusedWithOwnMessage(repo, ['edit', 'W1', '--slice', 'whole'], /already/i);
  });

  it.each(['D1', 'A1', 'AC1', 'S1'])('is refused on %s, which is not a work item', (id) => {
    const { repo } = slicedTask();
    refusedWithOwnMessage(repo, ['edit', id, '--slice', 'S2'], /work item/i, 'text\n');
  });

  it('is refused without a value', () => {
    const { repo } = twoSlicesWithItems();
    refused(repo, ['edit', 'W1', '--slice'], /--slice requires a value/);
  });
});
