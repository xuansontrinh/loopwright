import { describe, expect, it } from 'vitest';
import { refused, sectionOf, taskText, write } from './lw-write-helpers.js';
import { flatTask, slicedTask } from './work-items-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'first plan');

const addWhole = (repo: string, text: string) => write(repo, ['add', 'work-item', '--slice', 'whole'], text);

describe('add work-item --slice whole', () => {
  it('creates the Whole branch line after the last slice on first use, with the item under it', () => {
    const { repo } = slicedTask([
      ['- S1 ✅ [passed] first — AC1', '- W1 ✅ a'],
      ['- S2 ✅ [passed] second — AC1', '- W4 ✅ b'],
    ]);
    expect(sectionOf(addWhole(repo, 'fix the parser [src/p.ts]\n'), 'Slices')).toBe(
      [
        '- S1 ✅ [passed] first — AC1',
        '  - W1 ✅ a',
        '- S2 ✅ [passed] second — AC1',
        '  - W4 ✅ b',
        '- Whole branch',
        `  - W5 ⬜ ${FROM} fix the parser [src/p.ts]`,
      ].join('\n'),
    );
  });

  it('puts a second item after the first, under the same line', () => {
    const { repo } = slicedTask();
    addWhole(repo, 'first fix\n');
    const text = addWhole(repo, 'second fix\n');
    expect(sectionOf(text, 'Slices')!.split('\n').slice(-3)).toEqual([
      '- Whole branch',
      `  - W1 ⬜ ${FROM} first fix`,
      `  - W2 ⬜ ${FROM} second fix`,
    ]);
    expect(text.match(/^- Whole branch$/gm)).toHaveLength(1);
  });

  it('puts a new slice before the Whole branch line', () => {
    const { repo } = slicedTask();
    addWhole(repo, 'fix\n');
    const lines = sectionOf(write(repo, ['add', 'slice'], 'third — AC1\n'), 'Slices')!.split('\n');
    const whole = lines.indexOf('- Whole branch');
    expect(lines[whole - 1]).toMatch(/^- S3 .*third — AC1/);
    expect(lines.slice(whole)).toEqual(['- Whole branch', `  - W1 ⬜ ${FROM} fix`]);
  });

  it('is refused in a task without slices and leaves the task file unchanged', () => {
    const { repo } = flatTask();
    const before = taskText(repo);
    refused(repo, ['add', 'work-item', '--slice', 'whole'], /add work-item: no slice 'whole'/, 'text\n');
    expect(taskText(repo)).toBe(before);
  });
});
