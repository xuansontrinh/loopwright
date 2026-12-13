import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { codexWith } from './codex-script.js';
import { validVerdict } from './fake-codex.js';
import { git, runLw } from './helpers.js';
import { DIR, repoWithSubRepo, SUB_REPO_KINDS } from './review-sub-repo-helpers.js';
import { DEFAULT_CONFIG } from '../../src/core/config.js';

const { fingerprint, contentEntries } = await import(
  pathToFileURL(resolve(__dirname, '../../content/hooks/lib.mjs')).href
);

const WRITE_VERDICT = `fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(validVerdict))});`;

function reviewIn(repo: string, exec: string) {
  writeFileSync(
    join(repo, '.loopwright/config.json'),
    JSON.stringify({
      ...DEFAULT_CONFIG,
      crossAgentReview: 'codex',
      models: {
        ...DEFAULT_CONFIG.models,
        crossAgentReviewer: { ...DEFAULT_CONFIG.models.crossAgentReviewer, codex: 'inherit' },
      },
    }),
  );
  const PATH = codexWith(`${exec}\n${WRITE_VERDICT}`);
  const r = runLw(repo, ['codex-review'], 'Blind pass.\n', { PATH });
  expect(r.stdout, r.stderr).not.toBe('');
  return JSON.parse(r.stdout);
}

describe.skipIf(process.platform === 'win32').each(SUB_REPO_KINDS)(
  'lw.mjs codex-review change check inside $name',
  (kind) => {
    it.each([
      ['edits a file', `fs.writeFileSync('${DIR}/a.txt', 'edited\\n');`, `${DIR}/a.txt`],
      ['adds a file', `fs.writeFileSync('${DIR}/new.txt', 'new\\n');`, `${DIR}/new.txt`],
      ['deletes a file', `fs.rmSync('${DIR}/a.txt');`, `${DIR}/a.txt`],
    ])('prints an error naming the file and no verdict when codex %s', (_name, exec, path) => {
      const result = reviewIn(repoWithSubRepo(kind), exec);
      expect(result).not.toHaveProperty('verdict');
      expect(result.error).toContain(path);
    });

    it('prints the verdict when the sub-repo already held uncommitted changes and codex changes nothing', () => {
      const repo = repoWithSubRepo(kind);
      writeFileSync(join(repo, DIR, 'a.txt'), 'edited before the review\n');
      writeFileSync(join(repo, DIR, 'draft.txt'), 'draft\n');
      expect(reviewIn(repo, '')).toEqual({ verdict: validVerdict });
    });
  },
);

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review change check naming', () => {
  it('names a changed main-repo file without a separate review fingerprint item', () => {
    const result = reviewIn(repoWithSubRepo(SUB_REPO_KINDS[0]), `fs.writeFileSync('a.txt', 'edited\\n');`);
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toContain('a.txt');
    expect(result.error).not.toContain('review fingerprint');
  });
});

describe('review fingerprint entries', () => {
  it.each(SUB_REPO_KINDS)('fingerprint is the sha256 of the sorted content entries with $name', (kind) => {
    const repo = repoWithSubRepo(kind);
    writeFileSync(join(repo, DIR, 'a.txt'), 'edited\n');
    writeFileSync(join(repo, 'a.txt'), 'edited\n');
    const base = git(repo, ['rev-parse', 'HEAD']);
    const entries: string[] = contentEntries(repo, base);
    const h = createHash('sha256');
    for (const e of [...entries].sort()) h.update(e);
    expect(entries.some((e) => e.includes(`${DIR}/a.txt`))).toBe(true);
    expect(fingerprint(repo, base)).toBe(h.digest('hex'));
  });
});
