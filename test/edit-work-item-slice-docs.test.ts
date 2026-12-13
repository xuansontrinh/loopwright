import { describe, expect, it } from 'vitest';
import { readContent, readRepoFile } from './helpers.js';

const enforcement = readRepoFile('docs/enforcement.md');
const implementer = readContent(`agents/implementer.md`);

describe('moving a work item to another slice', () => {
  it('the writer reference names edit --slice for work items', () => {
    const edit = enforcement.split('\n').filter((l) => l.includes('`lw.mjs edit <id>`'));
    expect(edit.join('\n')).toContain('--slice S<n>|whole');
  });

  it('the implementer may move a work item', () => {
    const line = implementer.split('\n').find((l) => l.includes('You may add a work item'))!;
    expect(line).toMatch(/\bmove\b/);
    expect(line).toContain('--slice');
  });
});
