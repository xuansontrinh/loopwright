import { describe, expect, it } from 'vitest';
import { sectionOf, write, writerTask } from './lw-write-helpers.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'after R1');

describe('add sub-lines', () => {
  it.each([
    ['an indented line', '  rejected: x, because y\n'],
    ['a line starting with a dash', '- rejected: x, because y\n'],
    ['an indented line starting with a dash', '  - rejected: x, because y\n'],
  ])('a decision sub-line from %s is written trimmed with one dash', (_name, line) => {
    const { repo } = writerTask();
    const text = write(repo, ['add', 'decision', '--tag', 'asked'], `Pick X\n${line}`);
    expect(sectionOf(text, 'Decisions')!.split('\n').slice(-2)).toEqual([
      `- D5 🙋 [asked] ${FROM} Pick X`,
      '  - rejected: x, because y',
    ]);
  });

  it('a slice sub-line is written trimmed with one dash', () => {
    const { repo } = writerTask();
    const text = write(repo, ['add', 'slice'], 'third — AC1\n  - note: z  \n');
    expect(sectionOf(text, 'Slices')!.split('\n').slice(-2)).toEqual([
      `- S3 ⬜ [todo] ${FROM} third — AC1`,
      '  - note: z',
    ]);
  });
});

describe('add entry text', () => {
  it('leading spaces on the first line are dropped', () => {
    const { repo } = writerTask();
    const text = write(repo, ['add', 'decision', '--tag', 'asked'], '  Pick X\n');
    expect(sectionOf(text, 'Decisions')).toContain(`- D5 🙋 [asked] ${FROM} Pick X`);
  });
});

describe('edit new text', () => {
  it('leading spaces on the new text are dropped', () => {
    const { repo } = writerTask();
    const text = write(repo, ['edit', 'D1'], '  New text\n');
    expect(sectionOf(text, 'Decisions')).toContain('- D1 🙋 [asked] New text');
  });
});
