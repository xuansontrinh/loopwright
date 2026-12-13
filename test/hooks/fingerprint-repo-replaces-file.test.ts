import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allDistinct, commitAll, fingerprintsAfterEdits, fp } from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo } from './helpers.js';

/** Replaces the tracked file `name` with a git repo holding `c.txt`, committed inside it when `commitInside` is set. Returns the repo folder. */
const replaceWithRepo = (parent: string, name: string, commitInside: boolean) => {
  rmSync(join(parent, name));
  mkdirSync(join(parent, name));
  const nested = join(parent, name);
  git(nested, ['init', '-q', '-b', 'main']);
  writeFileSync(join(nested, 'c.txt'), 'c\n');
  if (commitInside) commitAll(nested, 'init');
  return nested;
};

describe('fingerprint after a file added since the base is replaced by a nested repo', () => {
  const setup = () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    writeFileSync(join(parent, 'added.txt'), 'added\n');
    commitAll(parent, 'add added.txt');
    return { parent, base, nested: replaceWithRepo(parent, 'added.txt', true) };
  };

  it('changes with each edit and new file inside the repo', () => {
    const { parent, base, nested } = setup();
    const seen = fingerprintsAfterEdits(parent, base, 'added.txt/c.txt', ['c2\n', 'c3\n']);
    writeFileSync(join(nested, 'd.txt'), 'd\n');
    seen.push(fp(parent, base));
    allDistinct(seen);
  });

  it('stays the same when the repo is committed inside it or staged in the parent', () => {
    const { parent, base, nested } = setup();
    const [, edited] = fingerprintsAfterEdits(parent, base, 'added.txt/c.txt', ['c2\n']);
    commitAll(nested, 'commit inside the nested repo');
    expect(fp(parent, base)).toBe(edited);
    git(parent, ['add', '-A']);
    expect(fp(parent, base)).toBe(edited);
    git(parent, ['commit', '-q', '-m', 'record the repo']);
    expect(fp(parent, base)).toBe(edited);
  });
});

describe('fingerprint after a file is replaced by a nested repo that has no commit yet', () => {
  const setup = () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    return { parent, base, nested: replaceWithRepo(parent, 'a.txt', false) };
  };

  it('changes with each edit and new file inside the repo', () => {
    const { parent, base, nested } = setup();
    const seen = fingerprintsAfterEdits(parent, base, 'a.txt/c.txt', ['c2\n', 'c3\n']);
    writeFileSync(join(nested, 'd.txt'), 'd\n');
    seen.push(fp(parent, base));
    allDistinct(seen);
  });

  it('stays the same when the repo gets its first commit', () => {
    const { parent, base, nested } = setup();
    const [, edited] = fingerprintsAfterEdits(parent, base, 'a.txt/c.txt', ['c2\n']);
    commitAll(nested, 'first commit');
    expect(fp(parent, base)).toBe(edited);
    git(parent, ['add', '-A']);
    expect(fp(parent, base)).toBe(edited);
  });
});
