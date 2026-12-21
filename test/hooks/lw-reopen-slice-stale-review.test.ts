import { describe, expect, it } from 'vitest';
import { briefSlice, fourSliceSession, lastEvent, reviewingSlice } from './reopen-slice-fixtures.js';

type Session = ReturnType<typeof fourSliceSession>;

/** Two slices reviewed together and passed; only the first is marked passed so far. */
function secondSliceStillOpen() {
  const s = fourSliceSession();
  reviewingSlice(s, 2);
  s.lw('reopen', 'test', '--slice', 'S2,S3', 'Slices S2 and S3: the tests were wrong');
  s.lw('mark', 'S3', 'tested');
  s.lw('stage', 'build');
  s.lw('stage', 'review');
  s.lw('verdict', 'pass', '--round', '1');
  s.lw('mark', 'S2', 'passed');
  return s;
}

function expectGoBackScope(s: Session, reason: string, slice: string) {
  s.lw('reopen', 'test', reason);
  expect(lastEvent(s.repo, 'reopen', 'test')).toMatchObject({ slice });
  s.lw('stage', 'test');
  expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice });
}

/** Slice 1 passed, slice 2 tested; a pulled commit sends slice 1 back through Test, Build and a failed review. */
function failedPullReview() {
  const s = fourSliceSession();
  reviewingSlice(s, 2);
  s.lw('reopen', 'test', '--slice', 'S1', 'A pulled commit changed slice S1 tests');
  s.lw('stage', 'build');
  s.lw('stage', 'review');
  s.lw('verdict', 'fail', '--round', '2');
  return s;
}

describe('a go-back over several slices until each is marked passed', () => {
  it('keeps the whole scope for a second review after a passing verdict, then releases it', () => {
    const s = secondSliceStillOpen();
    expect(briefSlice(s.repo, 'reviewer')).toBe('S2,S3');
    s.lw('stage', 'review');
    expect(lastEvent(s.repo, 'stage', 'review')).toMatchObject({ slice: 'S2,S3' });
    s.lw('mark', 'S3', 'passed');
    expect(briefSlice(s.repo, 'reviewer')).toBe('S4');
  });

  it('keeps the reviewed scope after a failed review although its first slice is already marked passed', () => {
    const s = secondSliceStillOpen();
    s.lw('stage', 'review');
    s.lw('verdict', 'fail', '--round', '2');
    expectGoBackScope(s, 'Slices S2 and S3: a finding shows the tests are wrong', 'S2,S3');
  });

  it('keeps the slice of a failed review whose mark stayed passed through a pull', () => {
    const s = failedPullReview();
    expectGoBackScope(s, 'The tests of slice S1 are wrong', 'S1');
  });

  it('keeps the slice of a pull go-back when the next Build goes back again without --slice', () => {
    const s = failedPullReview();
    s.lw('reopen', 'test', 'The tests of slice S1 are wrong');
    s.lw('stage', 'test');
    s.lw('stage', 'build');
    expectGoBackScope(s, 'The build shows slice S1 tests are wrong', 'S1');
  });
});
