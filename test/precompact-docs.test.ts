import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';

const enforcement = readRepoFile('docs/enforcement.md');

describe('compaction instructions docs', () => {
  it('enforcement doc lists the compaction-instructions hook as Claude Code only', () => {
    const line = enforcement.split('\n').find((l) => /PreCompact/.test(l));
    expect(line).toBeDefined();
    expect(line).toMatch(/compaction instructions/i);
    expect(line).toMatch(/Claude Code only/i);
  });
});
