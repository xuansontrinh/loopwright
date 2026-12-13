import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addSubmodule,
  allDistinct,
  allowFile,
  commitAll,
  fingerprintsAfterEdits,
  fp,
  parentWithSubmodule,
} from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo } from './helpers.js';

describe('fingerprint of a submodule added after the base commit', () => {
  it.each([
    ['staged', false],
    ['committed', true],
  ])('each edit inside it changes the fingerprint when it is %s', (_label, commit) => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    addSubmodule(parent, makeBareRepo(), 'newsub');
    if (commit) commitAll(parent, 'add newsub');
    allDistinct(fingerprintsAfterEdits(parent, base, 'newsub/a.txt', ['two\n', 'three\n']));
  });

  it('a new untracked file inside it changes the fingerprint', () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    addSubmodule(parent, makeBareRepo(), 'newsub');
    const before = fp(parent, base);
    writeFileSync(join(parent, 'newsub/extra.txt'), 'extra\n');
    expect(fp(parent, base)).not.toBe(before);
  });
});

describe('fingerprint of a submodule present at the base commit', () => {
  it.each([[false], [true]])(
    'each edit and each new untracked file inside it changes the fingerprint (ignore=all: %s)',
    (ignoreAll) => {
      const { parent, base } = parentWithSubmodule();
      if (ignoreAll) git(parent, ['config', 'submodule.sub.ignore', 'all']);
      const seen = fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n', 'three\n']);
      writeFileSync(join(parent, 'sub/extra.txt'), 'extra\n');
      seen.push(fp(parent, base));
      writeFileSync(join(parent, 'sub/extra.txt'), 'extra changed\n');
      seen.push(fp(parent, base));
      allDistinct(seen);
    },
  );

  it('diff.ignoreSubmodules=all does not hide edits inside it', () => {
    const { parent, base } = parentWithSubmodule();
    git(parent, ['config', 'diff.ignoreSubmodules', 'all']);
    allDistinct(fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n', 'three\n']));
  });

  it('reverting an edit restores the fingerprint', () => {
    const { parent, base } = parentWithSubmodule();
    const [clean] = fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n']);
    writeFileSync(join(parent, 'sub/a.txt'), 'one\n');
    expect(fp(parent, base)).toBe(clean);
  });
});

describe('fingerprint of a nested git repo that is not a submodule', () => {
  it('each edit inside it changes the fingerprint when it has commits', () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    const nested = join(parent, 'nested');
    mkdirSync(nested);
    git(nested, ['init', '-q', '-b', 'main']);
    writeFileSync(join(nested, 'n.txt'), 'one\n');
    commitAll(nested, 'nested init');
    allDistinct(fingerprintsAfterEdits(parent, base, 'nested/n.txt', ['two\n', 'three\n']));
  });

  it('each edit and each new file inside it changes the fingerprint when it has no commits', () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    const nested = join(parent, 'nested');
    mkdirSync(nested);
    git(nested, ['init', '-q', '-b', 'main']);
    writeFileSync(join(nested, 'n.txt'), 'one\n');
    const seen = fingerprintsAfterEdits(parent, base, 'nested/n.txt', ['two\n', 'three\n']);
    writeFileSync(join(nested, 'more.txt'), 'more\n');
    seen.push(fp(parent, base));
    allDistinct(seen);
  });

  it('a file its own .gitignore excludes does not change the fingerprint', () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    const nested = join(parent, 'nested');
    mkdirSync(nested);
    git(nested, ['init', '-q', '-b', 'main']);
    writeFileSync(join(nested, '.gitignore'), 'skip.txt\n');
    writeFileSync(join(nested, 'n.txt'), 'one\n');
    const before = fp(parent, base);
    writeFileSync(join(nested, 'skip.txt'), 'ignored\n');
    expect(fp(parent, base)).toBe(before);
  });
});

describe('fingerprint of submodules inside submodules and uninitialized ones', () => {
  it('each edit inside a submodule of a submodule changes the fingerprint', () => {
    const inner = makeBareRepo();
    const middle = makeBareRepo();
    addSubmodule(middle, inner, 'inner');
    commitAll(middle, 'add inner');
    const { parent, base } = parentWithSubmodule(middle);
    allDistinct(fingerprintsAfterEdits(parent, base, 'sub/inner/a.txt', ['two\n', 'three\n']));
  });

  it('an uninitialized submodule folder gives no error and the fingerprint matches the initialized clean one', () => {
    const { parent } = parentWithSubmodule();
    const clone = `${parent}-clone`;
    allowFile(parent, ['clone', '-q', parent, clone]);
    const base = git(clone, ['rev-parse', 'HEAD']);
    const uninitialized = fp(clone, base);
    allowFile(clone, ['submodule', 'update', '-q', '--init']);
    expect(fp(clone, base)).toBe(uninitialized);
  });
});
