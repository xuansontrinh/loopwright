import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { largeSession, nowOf } from './progress-trail-fixtures.js';
import { write } from './lw-write-helpers.js';

function failedRoundAfterScopeChange() {
  const s = largeSession({ 'fix-round cap': '3' });
  s.lw('stage', 'test');
  s.lw('mark', 'S1', 'tested');
  write(s.repo, ['add', 'round', '--scope', 'S1'], 'fail — 1 blocking\n');
  write(s.repo, ['add', 'scope-change'], 'siblings included\n');
  write(s.repo, ['add', 'round', '--scope', 'S1'], 'fail — 1 blocking\n');
  return s;
}

describe('fix round count in a task file that already repeats round labels', () => {
  it('counts the failure made after the scope change although it carries the label of an earlier round', () => {
    const s = failedRoundAfterScopeChange();
    writeFileSync(s.file, readFileSync(s.file, 'utf8').replace('- R2 S1:', '- R1 S1:'));
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 1 of 3');
  });

  it('counts from the Review log when no verdict was recorded, as after the state is rebuilt from the task file', () => {
    const s = failedRoundAfterScopeChange();
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 1 of 3');
  });
});
