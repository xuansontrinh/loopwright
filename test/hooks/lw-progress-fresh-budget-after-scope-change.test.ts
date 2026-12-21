import { describe, expect, it } from 'vitest';
import { failedReview, inBuild, largeSession, nowOf } from './progress-trail-fixtures.js';
import { write } from './lw-write-helpers.js';

function backToBuildAfterScopeChange(s: ReturnType<typeof largeSession>) {
  inBuild(s);
  failedReview(s, 1);
  s.lw('stage', 'build');
  failedReview(s, 2);
  write(s.repo, ['add', 'scope-change'], 'siblings included\n');
  s.lw('reopen', 'plan', 'scope grew');
  s.lw('mark', 'S1', 'todo');
  inBuild(s);
}

describe('fix round count after a scope change', () => {
  it('starts again at one on the first fix after going back to Plan', () => {
    const s = largeSession({ 'fix-round cap': '3' });
    backToBuildAfterScopeChange(s);
    failedReview(s, 3);
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 1 of 3');
  });

  it('says a slice passed after the fix rounds made since the scope change', () => {
    const s = largeSession({ 'fix-round cap': '3' });
    backToBuildAfterScopeChange(s);
    failedReview(s, 3);
    s.lw('stage', 'build');
    s.lw('stage', 'review');
    s.lw('verdict', 'pass', '--round', '4');
    write(s.repo, ['add', 'round', '--scope', 'S1'], 'pass — 0 blocking\n');
    s.lw('mark', 'S1', 'passed');
    expect(nowOf(s.lw('stage', 'test'))).toMatch(/slice 1 passed after 1 fix round(?!s)/);
  });

  it('keeps counting when the task goes back without a scope-change line', () => {
    const s = largeSession({ 'fix-round cap': '3' });
    inBuild(s);
    failedReview(s, 1);
    s.lw('stage', 'build');
    s.lw('reopen', 'test', 'criterion was wrong');
    s.lw('mark', 'S1', 'todo');
    inBuild(s);
    failedReview(s, 2);
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 2 of 3');
  });
});
