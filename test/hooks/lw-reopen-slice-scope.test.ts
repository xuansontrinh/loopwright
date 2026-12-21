import { describe, expect, it } from 'vitest';
import { nowOf, sliceLine } from './progress-trail-fixtures.js';
import { fourSliceSession, lastEvent, marksOf, passSlice, reviewingSlice } from './reopen-slice-fixtures.js';

describe('going back to Test over the slice under review', () => {
  it('names that slice in the Now line and the stage event and leaves the slice marks alone', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    expect(nowOf(s.lw('reopen', 'test', 'Slice S2 AC1 only: the test was wrong'))).toMatch(
      /^\*\*Now: Test, slice 2 of 4 \(second slice\)\*\*/,
    );
    const lines = s.lw('stage', 'test');
    expect(nowOf(lines)).toMatch(/^\*\*Now: Test, slice 2 of 4 \(second slice\)\*\*/);
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'S2' });
    expect(marksOf(s.file)).toEqual(['S1 passed', 'S2 tested', 'S3 todo', 'S4 todo']);
  });
});

describe('going back to Plan over the slice under review', () => {
  it('names that slice in the Now line, the stage event and the trail, and marks it todo', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    s.lw('reopen', 'plan', 'Slice S2 AC1 only: the approach was wrong');
    s.lw('set', 'plan', 'confirmed');
    const lines = s.lw('stage', 'test');
    expect(nowOf(lines)).toMatch(/^\*\*Now: Test, slice 2 of 4 \(second slice\)\*\*/);
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'S2' });
    expect(sliceLine(lines, 'slice 2')).toMatch(/Test ▶️$/);
    expect(lines.some((l) => l.startsWith('🧩 **slice 3:**'))).toBe(false);
    expect(marksOf(s.file)).toEqual(['S1 passed', 'S2 todo', 'S3 todo', 'S4 todo']);
  });
});

describe('Test with nothing reopened', () => {
  it('picks the first todo slice once the slice under review has passed', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    s.lw('verdict', 'pass', '--round', '1');
    s.lw('mark', 'S2', 'passed');
    const lines = s.lw('stage', 'test');
    expect(nowOf(lines)).toMatch(/^\*\*Now: Test, slice 3 of 4 \(third slice\)\*\*/);
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'S3' });
  });

  it('picks the first todo slice at the start of the task', () => {
    const s = fourSliceSession();
    passSlice(s, 1);
    expect(nowOf(s.lw('stage', 'test'))).toMatch(/^\*\*Now: Test, slice 2 of 4/);
  });
});
