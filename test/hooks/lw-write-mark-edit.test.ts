import { describe, expect, it } from 'vitest';
import { TAG_ICONS, refused, sectionOf, write, writerTask } from './lw-write-helpers.js';

const SIMPLIFY = '- Simplify: 1 obvious applied, 0 trade-off applied, 0 declined';

describe('mark', () => {
  it.each([
    ['S2', 'passed', `- S2 ${TAG_ICONS.passed} [passed] two — AC2`],
    ['S2', 'tested', `- S2 ${TAG_ICONS.tested} [tested] two — AC2`],
    ['S1', 'todo', `- S1 ${TAG_ICONS.todo} [todo] one — AC1`],
  ])('%s %s rewrites the slice line with its icon', (id, state, expected) => {
    const { repo } = writerTask();
    const lines = sectionOf(write(repo, ['mark', id!, state!]), 'Slices')!.split('\n');
    expect(lines).toContain(expected);
    expect(lines).toHaveLength(2);
  });

  it('simplify applied drops the apply pending ending and keeps the rest of the line', () => {
    const { repo } = writerTask();
    const log = sectionOf(write(repo, ['mark', 'simplify', 'applied']), 'Review log')!.split('\n');
    expect(log[0]).toBe(SIMPLIFY);
    expect(log).toHaveLength(4);
  });

  it('refuses an id that is not in the file with its own message', () => {
    const { repo } = writerTask();
    refused(repo, ['mark', 'S9', 'passed'], /S9 not found/);
  });
});

describe('edit', () => {
  it('replaces a decision text and keeps its number, icon, tag and sub-lines', () => {
    const { repo } = writerTask();
    const lines = sectionOf(write(repo, ['edit', 'D1'], 'new `text` with $& kept\n'), 'Decisions')!.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      `- D1 ${TAG_ICONS.asked} [asked] new \`text\` with $& kept`,
      '  - rejected: x, because y',
    ]);
    expect(lines).toHaveLength(3);
  });

  it('replaces a slice text and keeps its mark', () => {
    const { repo } = writerTask();
    expect(sectionOf(write(repo, ['edit', 'S2'], 'renamed — AC2\n'), 'Slices')).toContain(
      `- S2 ${TAG_ICONS.todo} [todo] renamed — AC2`,
    );
  });

  it('replaces the text of a criterion and keeps its sub-lines', () => {
    const { repo } = writerTask();
    const lines = sectionOf(write(repo, ['edit', 'AC1'], 'first behavior, reworded\n'), 'Acceptance criteria')!.split(
      '\n',
    );
    expect(lines.slice(0, 3)).toEqual([
      '- AC1 first behavior, reworded',
      '  - interface: src/a.ts',
      '  - test: test/a.test.ts',
    ]);
  });

  it('--test replaces the test sub-line only', () => {
    const { repo } = writerTask();
    const lines = sectionOf(write(repo, ['edit', 'AC1', '--test', 'test/new.test.ts']), 'Acceptance criteria')!.split(
      '\n',
    );
    expect(lines.slice(0, 3)).toEqual([
      '- AC1 first behavior',
      '  - interface: src/a.ts',
      '  - test: test/new.test.ts',
    ]);
  });

  it('--interface replaces the interface sub-line only', () => {
    const { repo } = writerTask();
    const lines = sectionOf(write(repo, ['edit', 'AC1', '--interface', 'src/z.ts']), 'Acceptance criteria')!.split(
      '\n',
    );
    expect(lines.slice(0, 3)).toEqual(['- AC1 first behavior', '  - interface: src/z.ts', '  - test: test/a.test.ts']);
  });

  it('--test adds the sub-line under the interface when the criterion has none yet', () => {
    const { repo } = writerTask();
    const lines = sectionOf(write(repo, ['edit', 'AC2', '--test', 'test/b.test.ts']), 'Acceptance criteria')!.split(
      '\n',
    );
    expect(lines.slice(3)).toEqual(['- AC2 second behavior', '  - interface: src/b.ts', '  - test: test/b.test.ts']);
  });

  it('refuses an id that is not in the file with its own message', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'D9'], /D9 not found/, 'x\n');
  });
});
