import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addSubmodule,
  commitAll,
  fingerprintsAfterEdits,
  fp,
  parentWithSubmodule,
} from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo } from './helpers.js';

describe('fingerprint when commits move but content does not', () => {
  it('a commit inside a submodule present at the base leaves it unchanged', () => {
    const { parent, base } = parentWithSubmodule();
    const [, edited] = fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n']);
    commitAll(join(parent, 'sub'), 'work inside sub');
    expect(fp(parent, base)).toBe(edited);
  });

  it('a parent commit bumping the gitlink leaves it unchanged', () => {
    const { parent, base } = parentWithSubmodule();
    const [, edited] = fingerprintsAfterEdits(parent, base, 'sub/a.txt', ['two\n']);
    commitAll(join(parent, 'sub'), 'work inside sub');
    commitAll(parent, 'bump sub');
    expect(fp(parent, base)).toBe(edited);
  });

  it('a commit inside a submodule added after the base leaves it unchanged', () => {
    const parent = makeBareRepo();
    const base = git(parent, ['rev-parse', 'HEAD']);
    addSubmodule(parent, makeBareRepo(), 'newsub');
    const [, edited] = fingerprintsAfterEdits(parent, base, 'newsub/a.txt', ['two\n']);
    commitAll(join(parent, 'newsub'), 'work inside newsub');
    commitAll(parent, 'add newsub');
    expect(fp(parent, base)).toBe(edited);
  });
});
