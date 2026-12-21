import { describe, expect, it } from 'vitest';
import { expectNoSnapshot, runLw } from './helpers.js';
import { doneSession, fourSliceSession, passSlice, reviewingSlice } from './reopen-slice-fixtures.js';

const reviewed = (repo: string) => JSON.parse(runLw(repo, ['brief', 'reviewer']).stdout).reviewed;

describe('the reviewed snapshot of a scope', () => {
  it('is offered only to a review of the scope it came from', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    expectNoSnapshot(s.repo, 'reviewer');
    s.lw('verdict', 'fail', '--round', '1');
    expect(reviewed(s.repo)).toEqual({ round: 1 });
    expect(runLw(s.repo, ['review-diff']).code).toBe(0);
  });

  it('is not offered to a slice resumed after another slice was reviewed in between', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    s.lw('verdict', 'fail', '--round', '1');
    s.lw('reopen', 'test', '--slice', 'S1', 'Slice S1 needs a change');
    passSlice(s, 1);
    s.lw('stage', 'review');
    expectNoSnapshot(s.repo, 'reviewer');
  });

  it('is not offered to the whole-branch review after a slice review', () => {
    const s = doneSession();
    s.lw('stage', 'review');
    expectNoSnapshot(s.repo, 'reviewer');
  });
});
