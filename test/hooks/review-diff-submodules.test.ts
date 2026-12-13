import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, runLw } from './helpers.js';
import { DIR, SUB_REPO_KINDS, repoWithSubRepo, verdict } from './review-sub-repo-helpers.js';

const write = (repo: string, file: string, text: string) => writeFileSync(join(repo, file), text);
const fileDiff = (path: string) => `diff --git a/${path} b/${path}`;

describe.each(SUB_REPO_KINDS)('lw.mjs review-diff --base with $name', (kind) => {
  it('shows an edited file and a new untracked file inside it as file diffs against the base', () => {
    const repo = repoWithSubRepo(kind);
    write(repo, `${DIR}/a.txt`, 'two\n');
    write(repo, `${DIR}/new.txt`, 'fresh\n');
    const r = runLw(repo, ['review-diff', '--base']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain(fileDiff(`${DIR}/a.txt`));
    expect(r.stdout).toContain('+two');
    expect(r.stdout).toContain(fileDiff(`${DIR}/new.txt`));
    expect(r.stdout).toContain('+fresh');
    expect(/^-one$/m.test(r.stdout)).toBe(kind.existedAtBase);
    expect(r.stdout).not.toContain('Subproject commit');
    expect(r.stdout).not.toContain(`${DIR}/.git`);
  });

  it('shows the whole change since the base after a verdict, not only what changed since it', () => {
    const repo = repoWithSubRepo(kind);
    write(repo, `${DIR}/a.txt`, 'two\n');
    verdict(repo);
    write(repo, `${DIR}/a.txt`, 'three\n');
    const r = runLw(repo, ['review-diff', '--base']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('+three');
    expect(r.stdout).not.toContain('+two');
  });
});

describe('lw.mjs review-diff --base next to edits outside a sub-repo', () => {
  it('shows an edit in the main repo together with an edit inside a submodule', () => {
    const repo = repoWithSubRepo(SUB_REPO_KINDS[0]!);
    write(repo, 'a.txt', 'main edit\n');
    write(repo, `${DIR}/a.txt`, 'sub edit\n');
    const r = runLw(repo, ['review-diff', '--base']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain(fileDiff('a.txt'));
    expect(r.stdout).toContain('+main edit');
    expect(r.stdout).toContain(fileDiff(`${DIR}/a.txt`));
    expect(r.stdout).toContain('+sub edit');
  });
});

describe.each(SUB_REPO_KINDS)('lw.mjs review-diff after a verdict with $name', (kind) => {
  it('shows an edit and a new file inside it, and leaves out a file untouched since the verdict', () => {
    const repo = repoWithSubRepo(kind);
    write(repo, `${DIR}/old.txt`, 'old\n');
    verdict(repo);
    write(repo, `${DIR}/a.txt`, 'two\n');
    write(repo, `${DIR}/new.txt`, 'fresh\n');
    const r = runLw(repo, ['review-diff']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain(fileDiff(`${DIR}/a.txt`));
    expect(r.stdout).toContain('-one');
    expect(r.stdout).toContain('+two');
    expect(r.stdout).toContain(fileDiff(`${DIR}/new.txt`));
    expect(r.stdout).toContain('+fresh');
    expect(r.stdout).not.toContain('old.txt');
    expect(r.stdout).not.toContain('Subproject commit');
  });

  it('prints nothing for a commit inside it that leaves the content as reviewed', () => {
    const repo = repoWithSubRepo(kind);
    write(repo, `${DIR}/a.txt`, 'two\n');
    verdict(repo);
    git(join(repo, DIR), ['commit', '-q', '-am', 'commit inside']);
    const r = runLw(repo, ['review-diff']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toBe('');
  });
});

describe.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'lw.mjs review-diff --base with read-only object stores',
  () => {
    it.each(SUB_REPO_KINDS)('shows the change inside $name without writing any object', (kind) => {
      const repo = repoWithSubRepo(kind);
      write(repo, `${DIR}/a.txt`, 'two\n');
      write(repo, `${DIR}/new.txt`, 'fresh\n');
      const stores = [join(repo, '.git/objects'), join(repo, '.git/modules'), join(repo, DIR, '.git/objects')];
      const chmod = (mode: string) => {
        for (const store of stores) spawnSync('chmod', ['-R', mode, store]);
      };
      const count = () => [repo, join(repo, DIR)].map((cwd) => git(cwd, ['count-objects', '-v']));
      const before = count();
      chmod('a-w');
      try {
        const r = runLw(repo, ['review-diff', '--base']);
        expect(r.code, r.stderr).toBe(0);
        expect(r.stdout).toContain('+two');
        expect(r.stdout).toContain('+fresh');
      } finally {
        chmod('u+w');
      }
      expect(count()).toEqual(before);
    });
  },
);
