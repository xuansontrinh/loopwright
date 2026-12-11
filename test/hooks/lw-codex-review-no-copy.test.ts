import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexWith } from './codex-script.js';
import { startedRepo, validVerdict } from './fake-codex.js';
import { git, runLw } from './helpers.js';

const worktrees = (repo: string) => git(repo, ['worktree', 'list', '--porcelain']).match(/^worktree /gm)!.length;

function review(codexReviewSetup?: string) {
  const scratch = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-no-copy-')));
  const PATH = codexWith(`
    const { execFileSync } = require('child_process');
    fs.writeFileSync(${JSON.stringify(join(scratch, 'worktrees'))}, execFileSync('git', ['worktree', 'list', '--porcelain']));
    fs.writeFileSync(${JSON.stringify(join(scratch, 'prompt'))}, a.at(-1));
    fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(validVerdict))});`);
  const repo = startedRepo({ codexModel: 'inherit', codexReviewSetup });
  const r = runLw(repo, ['codex-review'], 'Blind pass.\n', { PATH });
  expect(JSON.parse(r.stdout), r.stderr).toHaveProperty('verdict', validVerdict);
  return {
    repo,
    scratch,
    prompt: readFileSync(join(scratch, 'prompt'), 'utf8'),
    worktreesDuringRun: readFileSync(join(scratch, 'worktrees'), 'utf8').match(/^worktree /gm)!.length,
  };
}

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review without a throwaway copy', () => {
  it('creates no git worktree, during the run or after it', () => {
    const { repo, worktreesDuringRun } = review();
    expect(worktreesDuringRun).toBe(1);
    expect(worktrees(repo)).toBe(1);
  });

  it('tells codex nothing about a copy', () => {
    const { prompt } = review();
    expect(prompt).toContain('Blind pass.');
    expect(prompt).not.toMatch(/copy|throwaway/i);
  });

  it('runs no setup command even when config.json has codexReviewSetup', () => {
    const scratch = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-setup-')));
    const marker = join(scratch, 'setup-ran');
    writeFileSync(join(scratch, 'setup.cjs'), `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran');`);
    const { repo } = review(`node ${JSON.stringify(join(scratch, 'setup.cjs'))}`);
    expect(existsSync(marker)).toBe(false);
    expect(worktrees(repo)).toBe(1);
  });

  it('does not let a failing codexReviewSetup stop the review', () => {
    review('exit 3');
  });
});
