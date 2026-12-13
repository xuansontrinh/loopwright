import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fp } from './fingerprint-submodule-helpers.js';
import { git, makeBareRepo } from './helpers.js';

describe('fingerprint where the file system cannot tell modes or links', () => {
  it.skipIf(process.platform === 'win32')(
    'takes the exec bit from the base with core.fileMode off and from the file with it on',
    () => {
      const repo = makeBareRepo();
      chmodSync(join(repo, 'a.txt'), 0o755);
      git(repo, ['commit', '-q', '-am', 'make executable']);
      const base = git(repo, ['rev-parse', 'HEAD']);
      git(repo, ['config', 'core.fileMode', 'false']);
      writeFileSync(join(repo, 'a.txt'), 'edited\n');
      chmodSync(join(repo, 'a.txt'), 0o644);
      const fromBase = fp(repo, base);
      git(repo, ['config', 'core.fileMode', 'true']);
      expect(fp(repo, base)).not.toBe(fromBase);
    },
  );

  it('treats a link the base holds as a file holding its target with core.symlinks off', () => {
    const repo = makeBareRepo();
    writeFileSync(join(repo, 'link'), 'a.txt');
    git(repo, ['update-index', '--add', '--cacheinfo', `120000,${git(repo, ['hash-object', '-w', 'link'])},link`]);
    git(repo, ['commit', '-q', '-m', 'link']);
    const base = git(repo, ['rev-parse', 'HEAD']);
    git(repo, ['config', 'core.symlinks', 'false']);
    const before = fp(repo, base);
    writeFileSync(join(repo, 'link'), 'other.txt');
    git(repo, ['add', 'link']);
    writeFileSync(join(repo, 'link'), 'a.txt');
    expect(fp(repo, base)).toBe(before);
  });
});
