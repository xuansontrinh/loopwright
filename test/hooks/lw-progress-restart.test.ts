import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { largeSession, nowOf, sliceLine } from './progress-trail-fixtures.js';
import { TASK, progressOf } from './task-file-fixtures.js';

describe('progress block across a forced restart', () => {
  it('keeps every earlier step when the active task is restarted', () => {
    const { repo, file, lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('verdict', 'pass', '--round', '1');
    lw('mark', 'S1', 'passed');
    lw('stage', 'test');
    lw('mark', 'S2', 'tested');
    lw('stage', 'build');
    const r = runLw(repo, ['start', TASK, '--force', '--base', 'HEAD']);
    expect(r.code, r.stderr).toBe(0);
    lw('stage', 'build');
    const lines = progressOf(readFileSync(file, 'utf8'));
    expect(sliceLine(lines, 'slice 1')).toContain('Review ✅');
    expect(sliceLine(lines, 'slice 2')).toContain('Test ✅');
  });

  it('says a slice passed with no fix rounds when its first review passed', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('verdict', 'pass', '--round', '1');
    lw('mark', 'S1', 'passed');
    const now = nowOf(lw('stage', 'test'));
    expect(now).toContain('slice 1 passed with no fix rounds');
    expect(now).not.toContain('after 0');
  });
});
