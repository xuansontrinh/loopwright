import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addSubmodule, commitAll } from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo, makeRepo, runLw, startReviewTask } from './helpers.js';

export type SubRepoKind = { name: string; existedAtBase: boolean; make: (repo: string) => void };

/** Each kind leaves `dir/a.txt` ("one") committed inside the sub-repo `dir`. */
export const DIR = 'dir';

export const SUB_REPO_KINDS: SubRepoKind[] = [
  {
    name: 'a submodule present at the base commit',
    existedAtBase: true,
    make: (repo) => {
      addSubmodule(repo, makeBareRepo(), DIR);
      commitAll(repo, 'add the submodule');
    },
  },
  {
    name: 'a submodule added after the base commit',
    existedAtBase: false,
    make: (repo) => addSubmodule(repo, makeBareRepo(), DIR),
  },
  {
    name: 'a nested git repo that is not a submodule',
    existedAtBase: false,
    make: (repo) => {
      mkdirSync(join(repo, DIR));
      git(join(repo, DIR), ['init', '-q', '-b', 'main']);
      writeFileSync(join(repo, DIR, 'a.txt'), 'one\n');
      commitAll(join(repo, DIR), 'init');
    },
  },
];

/** A repo on a working branch where `kind` is set up; its task starts at the base commit, before the sub-repo exists unless the kind says it is part of the base. */
export function repoWithSubRepo(kind: SubRepoKind): string {
  const repo = makeRepo();
  git(repo, ['config', 'user.name', 'Test']);
  git(repo, ['config', 'user.email', 't@example.com']);
  git(repo, ['switch', '-q', '-c', 'work']);
  if (kind.existedAtBase) kind.make(repo);
  startReviewTask(repo);
  if (!kind.existedAtBase) kind.make(repo);
  return repo;
}

export const verdict = (repo: string) => {
  const r = runLw(repo, ['verdict', 'fail', '--round', '1']);
  if (r.code !== 0) throw new Error(r.stderr);
};
