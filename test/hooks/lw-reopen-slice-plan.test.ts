import { describe, expect, it } from 'vitest';
import { doneSession, fourSliceSession, lastEvent, marksOf, reviewingSlice } from './reopen-slice-fixtures.js';

describe('reopen plan --slice', () => {
  it('marks every named slice todo, a passed one too', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    s.lw('reopen', 'plan', '--slice', 'S1,S2', 'both slices need a new approach');
    expect(lastEvent(s.repo, 'reopen')).toMatchObject({ slice: 'S1,S2' });
    expect(marksOf(s.file)).toEqual(['S1 todo', 'S2 todo', 'S3 todo', 'S4 todo']);
  });

  it('marks nothing when every slice passed and none is named', () => {
    const s = doneSession();
    s.lw('reopen', 'plan', 'the whole change needs a new approach');
    expect(lastEvent(s.repo, 'reopen')?.slice).toBeUndefined();
    expect(marksOf(s.file)).toEqual(['S1 passed', 'S2 passed', 'S3 passed', 'S4 passed']);
  });
});
