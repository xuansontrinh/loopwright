import { describe, expect, it } from 'vitest';
import { reviewRound } from './minor-fixes-fixtures.js';
import { nowOf, sliceLine } from './progress-trail-fixtures.js';
import { briefSlice, fourSliceSession, marksOf, passSlice } from './reopen-slice-fixtures.js';

describe.each([
  ['test', 'Test', '↩️ Test ✅ → Build ▶️'],
  ['plan', 'Plan', '↩️ Plan ✅ → Test ✅ → Build ▶️'],
])('going back to %s without --slice after a failed whole-branch review', (target, stage, later) => {
  it('stays on the whole branch line with every slice passed', () => {
    const s = fourSliceSession();
    for (const n of [1, 2, 3, 4]) passSlice(s, n);
    reviewRound(s, 'fail', 1, 'whole');

    const back = s.lw('reopen', target, 'the finding needs a changed locked test');
    expect(sliceLine(back, 'whole branch')).toBe(`🧩 **whole branch:** Review ❌ → ↩️ ${stage} ▶️`);
    expect(briefSlice(s.repo, 'implementer')).toBe('whole branch');

    s.lw('stage', 'test');
    expect(briefSlice(s.repo, 'tester')).toBe('whole branch');
    const built = s.lw('stage', 'build');

    expect(sliceLine(built, 'whole branch')).toBe(`🧩 **whole branch:** Review ❌ → ${later}`);
    expect(nowOf(built)).toContain('**Now: Build, whole branch**');
    expect(built.filter((l) => l.startsWith('🧩'))).toHaveLength(5);
    expect(marksOf(s.file)).toEqual(['S1 passed', 'S2 passed', 'S3 passed', 'S4 passed']);
  });
});
