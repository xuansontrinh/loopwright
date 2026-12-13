import { describe, expect, it } from 'vitest';
import { refused, sectionOf, write, writerTask } from './lw-write-helpers.js';

const decisions = (text: string) => sectionOf(text, 'Decisions')!.split('\n');

describe('edit --sub-lines', () => {
  it('replaces the whole sub-line list, trimming each line and dropping a leading dash', () => {
    const { repo } = writerTask();
    const text = write(repo, ['edit', 'D1', '--sub-lines'], '  - rejected: a, because b\nrejected: c, because d  \n');
    expect(decisions(text)).toEqual([
      '- D1 🙋 [asked] first',
      '  - rejected: a, because b',
      '  - rejected: c, because d',
      '- D4 ☑️ [batch-confirmed] fourth',
    ]);
  });

  it('adds sub-lines to an entry that has none', () => {
    const { repo } = writerTask();
    expect(decisions(write(repo, ['edit', 'D4', '--sub-lines'], 'rejected: a, because b\n')).slice(2)).toEqual([
      '- D4 ☑️ [batch-confirmed] fourth',
      '  - rejected: a, because b',
    ]);
  });

  it('empty stdin removes every sub-line', () => {
    const { repo } = writerTask();
    expect(decisions(write(repo, ['edit', 'D1', '--sub-lines'], ''))).toEqual([
      '- D1 🙋 [asked] first',
      '- D4 ☑️ [batch-confirmed] fourth',
    ]);
  });

  it('works on an assumption and keeps its text and tag', () => {
    const { repo } = writerTask();
    expect(sectionOf(write(repo, ['edit', 'A1', '--sub-lines'], 'checked: twice\n'), 'Assumptions')).toBe(
      '- A1 ☑️ [confirmed] fact — evidence\n  - checked: twice',
    );
  });

  it('combines with --tag', () => {
    const { repo } = writerTask();
    expect(
      decisions(write(repo, ['edit', 'D1', '--tag', 'overridden', '--sub-lines'], 'rejected: z, because y\n')),
    ).toEqual(['- D1 ✏️ [overridden] first', '  - rejected: z, because y', '- D4 ☑️ [batch-confirmed] fourth']);
  });

  it.each([
    ['an acceptance criterion', 'AC1'],
    ['a slice', 'S1'],
  ])('is refused on %s with its own message', (_name, id) => {
    const { repo } = writerTask();
    refused(repo, ['edit', id, '--sub-lines'], new RegExp(`edit ${id} does not take --sub-lines`), 'x\n');
  });
});
