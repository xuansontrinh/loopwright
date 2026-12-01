import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { largeSession, nowOf } from './progress-trail-fixtures.js';
import { STALE_PROGRESS, layoutTask, progressOf } from './task-file-fixtures.js';

describe('progress block after a writer command on the active task', () => {
  it('mark moves the Now line to the next slice at once', () => {
    const { lw } = largeSession();
    expect(nowOf(lw('stage', 'test'))).toContain('slice 1 of 2');
    expect(nowOf(lw('mark', 'S1', 'passed'))).toContain('slice 2 of 2');
  });

  it('set of the fix round cap shows in the fix round on the Now line', () => {
    const { lw } = largeSession({ 'fix-round cap': '3' });
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('verdict', 'fail', '--round', '1');
    expect(nowOf(lw('stage', 'build'))).toContain('fix round 1 of 3');
    expect(nowOf(lw('set', 'fix-round cap', '2'))).toContain('fix round 1 of 2');
  });

  it('edit of the current slice shows its new title at once', () => {
    const { repo, file, lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'passed');
    expect(nowOf(lw('stage', 'test'))).toContain('(skills and docs)');
    const r = runLw(repo, ['edit', 'S2'], 'docs only — AC2\n');
    expect(r.code, r.stderr).toBe(0);
    expect(nowOf(progressOf(readFileSync(file, 'utf8')))).toContain('(docs only)');
  });
});

describe('writer aimed at another file', () => {
  it('leaves the progress block of a file that is not the active task unchanged', () => {
    const { repo } = largeSession();
    const other = 'tasks/other.md';
    const content = layoutTask({ settings: { status: 'proposed' } });
    writeFileSync(join(repo, '.loopwright', other), content);
    const r = runLw(repo, ['set', 'status', 'dropped', '--file', other]);
    expect(r.code, r.stderr).toBe(0);
    const after = readFileSync(join(repo, '.loopwright', other), 'utf8');
    expect(after).toContain('status: dropped');
    expect(progressOf(after)).toEqual(progressOf(STALE_PROGRESS));
  });
});
