import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw, startReviewTask } from './helpers.js';

describe.skipIf(process.platform === 'win32')('lw.mjs review-diff in a folder whose path holds a colon', () => {
  it('shows the change since the verdict', () => {
    const plain = makeRepo();
    const repo = `${plain}:colon`;
    renameSync(plain, repo);
    writeFileSync(join(repo, 'b.txt'), 'unchanged\n');
    git(repo, ['add', 'b.txt']);
    git(repo, ['commit', '-q', '-m', 'more']);
    startReviewTask(repo);
    expect(runLw(repo, ['verdict', 'fail', '--round', '1']).code).toBe(0);
    writeFileSync(join(repo, 'a.txt'), 'two\n');
    const r = runLw(repo, ['review-diff']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('+two');
  });
});
