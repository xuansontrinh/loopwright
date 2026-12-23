import { chmodSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changeFiles, history, installHook, MESSAGE, taskRepoOn } from './commit-branch-helpers.js';
import { git, runLw } from './helpers.js';
import { refusesWith } from './refusal-helpers.js';

const FLAG = '--skip-hooks';
const HOOK_ERROR = 'lint failed in an old file';

/** A repo on `branch` with staged changes and hooks that leave a `ran-<hook>` file and reject the commit. */
function rejectingRepo(branch = 'work'): string {
  const repo = taskRepoOn(branch);
  changeFiles(repo);
  git(repo, ['add', '-A']);
  for (const hook of ['pre-commit', 'commit-msg'])
    installHook(repo, `echo ran > ran-${hook}\necho "${HOOK_ERROR}" >&2\nexit 1`, hook);
  return repo;
}

const head = (repo: string) => git(repo, ['rev-parse', 'HEAD']);
const skippedEvents = (repo: string) =>
  history(repo).filter((e) => /hook/i.test(JSON.stringify(e)) && /skip/i.test(JSON.stringify(e)));

describe('lw.mjs commit --skip-hooks', () => {
  it('commits what a hook rejects, without running the pre-commit and commit-msg hooks', () => {
    const repo = rejectingRepo();
    const before = head(repo);
    const r = runLw(repo, ['commit', FLAG], MESSAGE);
    expect(r.code, r.stderr).toBe(0);
    expect(git(repo, ['rev-parse', 'HEAD~1'])).toBe(before);
    expect(git(repo, ['log', '-1', '--format=%s'])).toBe('Add the widget');
    expect(r.stdout).toContain(head(repo).slice(0, 7));
    expect(existsSync(join(repo, 'ran-pre-commit'))).toBe(false);
    expect(existsSync(join(repo, 'ran-commit-msg'))).toBe(false);
  });

  it('records in the history that hooks were skipped', () => {
    const repo = rejectingRepo();
    expect(skippedEvents(repo)).toEqual([]);
    const r = runLw(repo, ['commit', FLAG], MESSAGE);
    expect(r.code, r.stderr).toBe(0);
    expect(skippedEvents(repo)).not.toEqual([]);
    expect(JSON.stringify(history(repo))).toContain(head(repo).slice(0, 7));
  });

  it('runs the hooks again on the next commit without the flag', () => {
    const repo = rejectingRepo();
    expect(runLw(repo, ['commit', FLAG], MESSAGE).code).toBe(0);
    const committed = head(repo);
    writeFileSync(join(repo, 'a.txt'), 'three\n');
    git(repo, ['add', 'a.txt']);
    const r = runLw(repo, ['commit'], MESSAGE);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain(HOOK_ERROR);
    expect(head(repo)).toBe(committed);
  });

  it('still fails when the commit cannot be signed', () => {
    const repo = rejectingRepo();
    const signer = join(repo, '.git', 'failing-gpg');
    writeFileSync(signer, '#!/bin/sh\necho "no secret key" >&2\nexit 1\n');
    chmodSync(signer, 0o755);
    git(repo, ['config', 'commit.gpgsign', 'true']);
    git(repo, ['config', 'gpg.program', signer.replaceAll('\\', '/')]);
    const before = head(repo);
    const r = runLw(repo, ['commit', FLAG], MESSAGE);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/failed to sign/);
    expect(head(repo)).toBe(before);
    expect(skippedEvents(repo)).toEqual([]);
  });

  it('keeps refusing a blocked branch unless --on-blocked-branch is given too', () => {
    const repo = rejectingRepo('main');
    refusesWith(repo, ['commit', FLAG], /commit refused: .*\bmain\b/, MESSAGE);
    const r = runLw(repo, ['commit', FLAG, '--on-blocked-branch'], MESSAGE);
    expect(r.code, r.stderr).toBe(0);
  });

  it('refuses an extra word by name and makes no commit', () => {
    refusesWith(rejectingRepo(), ['commit', FLAG, 'zzextra'], /commit: unused zzextra$/m, MESSAGE);
  });
});
