import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, runLw } from './helpers.js';
import { DIR, SUB_REPO_KINDS, repoWithSubRepo } from './review-sub-repo-helpers.js';

const MESSAGE = 'Add the widget\n\nUsers asked for it.\n';

function stagedChangeWithHook(kind: (typeof SUB_REPO_KINDS)[number], script: string): string {
  const repo = repoWithSubRepo(kind);
  writeFileSync(join(repo, 'a.txt'), 'two\n');
  git(repo, ['add', 'a.txt']);
  const hook = join(repo, '.git', 'hooks', 'pre-commit');
  writeFileSync(hook, `#!/bin/sh\n${script}\n`);
  chmodSync(hook, 0o755);
  return repo;
}

describe.each(SUB_REPO_KINDS)('lw.mjs commit when a hook rewrites a file inside $name', (kind) => {
  it('commits and names the rewritten file inside it', () => {
    const repo = stagedChangeWithHook(kind, `echo formatted > ${DIR}/a.txt`);
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('hooks rewrote files after the review');
    expect(r.stdout).toContain(`${DIR}/a.txt`);
  });

  it('names no file inside it that the hook left alone', () => {
    const repo = stagedChangeWithHook(kind, 'true');
    writeFileSync(join(repo, DIR, 'a.txt'), 'edited before the commit\n');
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain('hooks rewrote files');
  });
});
