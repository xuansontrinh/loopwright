import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, makeRepo, runGuard, runLw } from './helpers.js';
import { toShortPath } from './short-path.js';

describe.skipIf(process.platform !== 'win32')('short-form paths', () => {
  it('lw lock works in a short-form path and the guard denies an edit through it', () => {
    const repo = toShortPath(makeRepo());
    // Soft, so a run in a long path still reports whether the lock and the guard work.
    expect
      .soft(repo, 'the repo path is not in the Windows short form (are short names turned off on this drive?)')
      .toContain('~');

    writeFileSync(join(repo, '.loopwright/tasks/2026-11-08-x.md'), '# T\n\n## Goal\n\nx\n');
    expect(runLw(repo, ['start', 'tasks/2026-11-08-x.md']).code).toBe(0);
    expect(runLw(repo, ['stage', 'test']).code).toBe(0);
    mkdirSync(join(repo, 'test'));
    const testFile = join(repo, 'test', 't.test.ts');
    writeFileSync(testFile, 'x');
    const lock = runLw(repo, ['lock', 'test/t.test.ts']);
    expect(lock.code, lock.stderr).toBe(0);
    expect(runLw(repo, ['stage', 'build']).code).toBe(0);

    expect(blockReason(runGuard(repo, 'claude', { file_path: testFile }))).toContain('locked acceptance test');
  });
});
