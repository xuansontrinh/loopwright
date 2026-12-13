import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allDistinct, fingerprintsAfterEdits, fp } from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo } from './helpers.js';

const base = (repo: string) => git(repo, ['rev-parse', 'HEAD']);
const canReadAnyFile = process.platform === 'win32' || process.getuid?.() === 0;

describe('fingerprint of an untracked file with a name git would misread as a path list line', () => {
  it.skipIf(process.platform === 'win32').each([
    ['a double-quoted name', '"a.txt"'],
    ['a name that starts with a quote', '"q".txt'],
    ['a name that ends in a carriage return', 'cr\r'],
  ])('changes with each edit of %s', (_label, name) => {
    const repo = makeBareRepo();
    allDistinct(fingerprintsAfterEdits(repo, base(repo), name, ['one\n', 'two\n']));
  });
});

describe('fingerprint of a file nobody can read', () => {
  it.skipIf(canReadAnyFile).each([
    ['an untracked file', true],
    ['a tracked file', false],
  ])('counts %s by its name without throwing and still sees other files change', (_label, untracked) => {
    const repo = makeBareRepo();
    const file = untracked ? 'secret.txt' : 'a.txt';
    const clean = fp(repo, base(repo));
    if (untracked) writeFileSync(join(repo, file), 'hidden\n');
    chmodSync(join(repo, file), 0o000);
    try {
      expect(fp(repo, base(repo))).not.toBe(clean);
      const [withFile] = fingerprintsAfterEdits(repo, base(repo), 'b.txt', ['two\n']);
      expect(withFile).toMatch(/^[0-9a-f]{64}$/);
      expect(fp(repo, base(repo))).not.toBe(withFile);
    } finally {
      chmodSync(join(repo, file), 0o644);
    }
  });
});
