import { describe, expect, it } from 'vitest';
import { MARKS } from './task-file-fixtures.js';
import { largeSession, nowOf, sliceLine } from './progress-trail-fixtures.js';

describe('progress block while the between-slices question waits', () => {
  it('keeps naming the slice that passed, with its Review done', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('verdict', 'pass', '--round', '1');
    lw('mark', 'S1', 'passed');
    const lines = lw('await-user', 'continue here or in a fresh context');
    expect(nowOf(lines)).toBe(
      `**Now: Review, slice 1 of 2 (first slice)** · waiting for you (continue here or in a fresh context) ${MARKS.paused}`,
    );
    expect(sliceLine(lines, 'slice 1')).toBe(
      `🧩 **slice 1:** Test ${MARKS.finished} → Build ${MARKS.finished} → Review ${MARKS.finished}`,
    );
  });
});
