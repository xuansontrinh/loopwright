import { describe, expect, it } from 'vitest';
import { WRITER_BODY, refused, sectionOf, write, writerTask } from './lw-write-helpers.js';

const BODY = WRITER_BODY.replace(
  /- AC1 first behavior[\s\S]*?(?=\n## 🧩)/,
  `- AC1 first behavior
  - interface: src/a.ts
  - test: test/a.test.ts
- AC2 [regression] second behavior
  - interface: src/b.ts
  - test: test/b.test.ts
- AC3 [repro] third behavior
`,
);

const criteria = (text: string) => sectionOf(text, 'Acceptance criteria')!.split('\n');

describe('edit --tag on an acceptance criterion', () => {
  it('swaps a regression tag to repro and leaves the sub-lines alone', () => {
    const { repo } = writerTask(BODY);
    expect(criteria(write(repo, ['edit', 'AC2', '--tag', 'repro']))).toEqual([
      '- AC1 first behavior',
      '  - interface: src/a.ts',
      '  - test: test/a.test.ts',
      '- AC2 [repro] second behavior',
      '  - interface: src/b.ts',
      '  - test: test/b.test.ts',
      '- AC3 [repro] third behavior',
    ]);
  });

  it('adds the tag right after the id on an untagged criterion', () => {
    const { repo } = writerTask(BODY);
    const lines = criteria(write(repo, ['edit', 'AC1', '--tag', 'regression']));
    expect(lines.slice(0, 3)).toEqual([
      '- AC1 [regression] first behavior',
      '  - interface: src/a.ts',
      '  - test: test/a.test.ts',
    ]);
  });

  it('changes the tag and the wording in one call', () => {
    const { repo } = writerTask(BODY);
    const lines = criteria(write(repo, ['edit', 'AC2', '--tag', 'repro'], 'new wording\n'));
    expect(lines[3]).toBe('- AC2 [repro] new wording');
  });

  it('refuses an unknown tag value', () => {
    const { repo } = writerTask(BODY);
    refused(repo, ['edit', 'AC1', '--tag', 'bogus'], /edit AC1 --tag needs one of repro, regression/);
  });

  it('refuses --tag on a decision', () => {
    const { repo } = writerTask(BODY);
    refused(repo, ['edit', 'D1', '--tag', 'asked'], /edit D1 does not take --tag/);
  });

  it('keeps the tag when only the wording changes', () => {
    const { repo } = writerTask(BODY);
    const lines = criteria(write(repo, ['edit', 'AC3'], 'new wording\n'));
    expect(lines[6]).toBe('- AC3 [repro] new wording');
  });
});
