import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allowFile, commitAll } from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo, makeRepo, runLw, startReviewTask } from './helpers.js';
import { DIR, SUB_REPO_KINDS, repoWithSubRepo, verdict } from './review-sub-repo-helpers.js';

const fileDiff = (path: string) => `diff --git a/${path} b/${path}`;
const AT_BASE = SUB_REPO_KINDS[0]!;

const reviewDiff = (repo: string, ...args: string[]) => {
  const r = runLw(repo, ['review-diff', ...args]);
  expect(r.code, r.stderr).toBe(0);
  return r.stdout;
};

const initRepoAt = (path: string) => {
  mkdirSync(path);
  git(path, ['init', '-q', '-b', 'main']);
  writeFileSync(join(path, 'n.txt'), 'n1\n');
};

const workRepoWithTask = () => {
  const repo = makeRepo();
  git(repo, ['switch', '-q', '-c', 'work']);
  startReviewTask(repo);
  return repo;
};

const emptyFolderInPlaceOfSubmodule = () => {
  const repo = repoWithSubRepo(AT_BASE);
  rmSync(join(repo, DIR), { recursive: true });
  mkdirSync(join(repo, DIR));
  return repo;
};

describe('lw.mjs review-diff --base with sub-repos in unusual states', () => {
  it('shows the files of a nested repo that has no commit yet', () => {
    const repo = workRepoWithTask();
    initRepoAt(join(repo, DIR));
    const out = reviewDiff(repo, '--base');
    expect(out).toContain(fileDiff(`${DIR}/n.txt`));
    expect(out).toContain('+n1');
  });

  it('shows the files of a submodule inside a submodule', () => {
    const repo = repoWithSubRepo(AT_BASE);
    allowFile(join(repo, DIR), ['submodule', 'add', '-q', makeBareRepo(), 'inner']);
    writeFileSync(join(repo, DIR, 'inner', 'a.txt'), 'deep\n');
    const out = reviewDiff(repo, '--base');
    expect(out).toContain(fileDiff(`${DIR}/inner/a.txt`));
    expect(out).toContain('+deep');
  });

  it('compares a submodule against its own HEAD when the commit the base recorded is gone', () => {
    const repo = repoWithSubRepo(AT_BASE);
    const sub = join(repo, DIR);
    git(sub, ['checkout', '-q', '--orphan', 'other']);
    writeFileSync(join(sub, 'a.txt'), 'two\n');
    commitAll(sub, 'unrelated');
    git(sub, ['branch', '-q', '-D', 'main']);
    git(sub, ['remote', 'remove', 'origin']);
    git(sub, ['reflog', 'expire', '--expire=now', '--all']);
    git(sub, ['gc', '-q', '--prune=now']);
    writeFileSync(join(sub, 'a.txt'), 'three\n');
    const out = reviewDiff(repo, '--base');
    expect(out).toContain('-two');
    expect(out).toContain('+three');
  });

  it('shows nothing for a submodule whose folder is empty', () => {
    expect(reviewDiff(emptyFolderInPlaceOfSubmodule(), '--base')).toBe('');
  });

  it('leaves out a linked worktree of the same repo inside the checkout', () => {
    const repo = repoWithSubRepo(AT_BASE);
    git(repo, ['worktree', 'add', '-q', '-b', 'other', 'linked']);
    writeFileSync(join(repo, 'linked', 'a.txt'), 'elsewhere\n');
    expect(reviewDiff(repo, '--base')).not.toContain('linked');
  });
});

describe('review-diff finds sub-repos the way the fingerprint does', () => {
  it('shows later edits to a file that replaced a submodule folder', () => {
    const repo = repoWithSubRepo(AT_BASE);
    rmSync(join(repo, DIR), { recursive: true });
    writeFileSync(join(repo, DIR), 'now a file\n');
    verdict(repo);
    writeFileSync(join(repo, DIR), 'edited file\n');
    const out = reviewDiff(repo);
    expect(out).toContain(fileDiff(DIR));
    expect(out).toContain('-now a file');
    expect(out).toContain('+edited file');
  });

  it('shows a submodule whose folder was deleted as deleted', () => {
    const repo = repoWithSubRepo(AT_BASE);
    rmSync(join(repo, DIR), { recursive: true });
    expect(reviewDiff(repo, '--base')).toContain('deleted file mode 160000');
  });

  it('shows the files of a nested repo that replaced a file of the base', () => {
    const repo = workRepoWithTask();
    rmSync(join(repo, 'a.txt'));
    initRepoAt(join(repo, 'a.txt'));
    commitAll(join(repo, 'a.txt'), 'init');
    expect(reviewDiff(repo, '--base')).toContain(fileDiff('a.txt/n.txt'));
    verdict(repo);
    writeFileSync(join(repo, 'a.txt', 'n.txt'), 'n2\n');
    const out = reviewDiff(repo);
    expect(out).toContain(fileDiff('a.txt/n.txt'));
    expect(out).toContain('+n2');
  });

  it('shows the files of a repo with no commit that replaced a file added after the base', () => {
    const repo = workRepoWithTask();
    writeFileSync(join(repo, 'f'), 'file\n');
    git(repo, ['add', 'f']);
    rmSync(join(repo, 'f'));
    initRepoAt(join(repo, 'f'));
    expect(reviewDiff(repo, '--base')).toContain(fileDiff('f/n.txt'));
  });

  it('shows files put into the folder of an uninitialized submodule', () => {
    const repo = emptyFolderInPlaceOfSubmodule();
    writeFileSync(join(repo, DIR, 'stray.txt'), 'stray\n');
    const out = reviewDiff(repo, '--base');
    expect(out).toContain(fileDiff(`${DIR}/stray.txt`));
    expect(out).toContain('+stray');
  });
});
