import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { activeTask, precompact } from './precompact-helpers.js';

describe('compaction instructions and the reviewer advice', () => {
  it("keeps the last review round's advice word for word", () => {
    const out = precompact(activeTask('review')).stdout;
    expect(lines(out, /^- /, /review round/, /advice/i, /word for word/)).not.toEqual([]);
  });
});
