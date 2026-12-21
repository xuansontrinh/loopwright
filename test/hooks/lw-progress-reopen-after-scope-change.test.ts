import { describe, expect, it } from 'vitest';
import { failedReview, inBuild, largeSession, nowOf } from './progress-trail-fixtures.js';
import { write } from './lw-write-helpers.js';

describe('fix round count after a scope change and a later ordinary go-back', () => {
  it('keeps counting the fix rounds made since the scope change', () => {
    const s = largeSession({ 'fix-round cap': '3' });
    inBuild(s);
    failedReview(s, 1);
    write(s.repo, ['add', 'scope-change'], 'siblings included\n');
    s.lw('reopen', 'plan', 'scope grew');
    s.lw('mark', 'S1', 'todo');
    inBuild(s);
    failedReview(s, 2);
    s.lw('reopen', 'test', 'criterion was wrong');
    s.lw('mark', 'S1', 'todo');
    inBuild(s);
    failedReview(s, 3);
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 2 of 3');
  });
});
