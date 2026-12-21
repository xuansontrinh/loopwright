import { describe, expect, it } from 'vitest';
import { nowOf, trailSession } from './progress-trail-fixtures.js';
import { refusesWith } from './refusal-helpers.js';
import { doneSession, fourSliceSession, lastEvent, reviewingSlice } from './reopen-slice-fixtures.js';

const namesInstead = (id: string) => new RegExp(`^(?![\\s\\S]*unused)[\\s\\S]*${id}`);

describe('reopen --slice', () => {
  it('names every listed slice in the Now line and the stage event', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    s.lw('reopen', 'test', '--slice', 'S2,S3', 'Slices S2 and S3: the tests were wrong');
    const lines = s.lw('stage', 'test');
    expect(nowOf(lines)).toMatch(/^\*\*Now: Test, slices 2 and 3 of 4/);
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'S2,S3' });
  });

  it('names a passed slice after going back from Done instead of the whole branch', () => {
    const s = doneSession();
    s.lw('reopen', 'test', '--slice', 'S2', 'Slice S2 AC1 only: the test was wrong');
    const lines = s.lw('stage', 'test');
    expect(nowOf(lines)).toMatch(/^\*\*Now: Test, slice 2 of 4 \(second slice\)\*\*/);
    expect(nowOf(lines)).not.toContain('whole branch');
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'S2' });
  });

  it('still records the whole branch after going back from Done with no slice named', () => {
    const s = doneSession();
    s.lw('reopen', 'test', 'the whole change needs another test');
    s.lw('stage', 'test');
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'whole branch' });
  });

  it('refuses a slice the task file does not define, naming it, and writes nothing', () => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    refusesWith(s.repo, ['reopen', 'test', '--slice', 'S9', 'the test was wrong'], namesInstead('S9'));
  });

  it('refuses the flag on a task without slices, naming the slice, and writes nothing', () => {
    const s = trailSession({ tier: 'standard' });
    s.lw('stage', 'test');
    s.lw('stage', 'build');
    refusesWith(s.repo, ['reopen', 'test', '--slice', 'S1', 'the test was wrong'], namesInstead('S1'));
  });
});
