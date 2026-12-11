import { chmodSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw, startReviewTask } from './helpers.js';

/** Every file and folder under `dir`, `dir` itself last, so folders are made writable again only after their files. */
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
    .concat(dir);

describe.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'lw.mjs review-diff with a read-only object store',
  () => {
    it('shows the change since the verdict without writing into .git/objects', () => {
      const repo = makeRepo();
      startReviewTask(repo);
      expect(runLw(repo, ['verdict', 'fail', '--round', '1']).code).toBe(0);
      writeFileSync(join(repo, 'a.txt'), 'two\n');
      writeFileSync(join(repo, 'new.txt'), 'brand new\n');
      const objects = join(repo, '.git/objects');
      const before = git(repo, ['count-objects', '-v']);
      for (const p of walk(objects)) chmodSync(p, 0o555);
      try {
        const r = runLw(repo, ['review-diff']);
        expect(r.code, r.stderr).toBe(0);
        expect(r.stdout).toContain('+two');
        expect(r.stdout).toContain('new.txt');
      } finally {
        for (const p of walk(objects)) chmodSync(p, 0o755);
      }
      expect(git(repo, ['count-objects', '-v'])).toBe(before);
    });
  },
);
