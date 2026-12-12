import { describe, expect, it } from 'vitest';
import { refused, sectionOf, write, writerTask } from './lw-write-helpers.js';

const criteria = (text: string) => sectionOf(text, 'Acceptance criteria')!.split('\n');

describe('edit with new wording on stdin and flags', () => {
  it('--test with new wording changes the wording and the test line in one call', () => {
    const { repo } = writerTask();
    const lines = criteria(write(repo, ['edit', 'AC1', '--test', 'test/new.test.ts'], 'new wording\n'));
    expect(lines.slice(0, 3)).toEqual(['- AC1 new wording', '  - interface: src/a.ts', '  - test: test/new.test.ts']);
  });

  it('--interface and --test with new wording change the wording and both sub-lines', () => {
    const { repo } = writerTask();
    const lines = criteria(
      write(repo, ['edit', 'AC1', '--interface', 'src/z.ts', '--test', 'test/z.test.ts'], 'new wording\n'),
    );
    expect(lines.slice(0, 3)).toEqual(['- AC1 new wording', '  - interface: src/z.ts', '  - test: test/z.test.ts']);
  });

  it('refuses two lines of new text and leaves the task file alone', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'AC1'], /edit takes one line of new text on stdin, got 2/, 'a\nb\n');
  });

  it('blank lines on stdin with --test change only the test line', () => {
    const { repo } = writerTask();
    const lines = criteria(write(repo, ['edit', 'AC1', '--test', 'test/new.test.ts'], '\n  \n'));
    expect(lines.slice(0, 3)).toEqual([
      '- AC1 first behavior',
      '  - interface: src/a.ts',
      '  - test: test/new.test.ts',
    ]);
  });
});
