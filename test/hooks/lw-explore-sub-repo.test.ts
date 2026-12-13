import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';
import { DIR, SUB_REPO_KINDS } from './review-sub-repo-helpers.js';

const home = () => {
  const h = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-explore-sub-repo-home-')));
  return { HOME: h, USERPROFILE: h };
};

describe.skipIf(process.platform === 'win32').each(SUB_REPO_KINDS)(
  'lw.mjs explore: dirty list inside $name',
  (kind) => {
    it.each([
      ['an edited file', 'a.txt', 'edited\n'],
      ['a new file', 'new.txt', 'new\n'],
    ])('names %s instead of the folder', (_name, file, content) => {
      const repo = makeRepo();
      git(repo, ['config', 'user.name', 'Test']);
      git(repo, ['config', 'user.email', 't@example.com']);
      kind.make(repo);
      writeFileSync(join(repo, DIR, file), content);

      const r = runLw(repo, ['explore', '.'], undefined, home());
      expect(r.code, r.stderr).toBe(0);
      const { dirty } = JSON.parse(r.stdout);
      expect(dirty).toContain(`${DIR}/${file}`);
      expect(dirty).not.toContain(DIR);
      expect(dirty).not.toContain(`${DIR}/`);
    });
  },
);
