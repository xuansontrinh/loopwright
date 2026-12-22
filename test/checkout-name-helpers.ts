import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, nestedRepo } from './hooks/helpers.js';

/** A committed checkout named `name` next to a plain folder `repo`, the name left once its edges are trimmed. */
export function makeCheckout(name: string): { checkout: string; neighbor: string } {
  const outer = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-name-')));
  const checkout = join(outer, name);
  const neighbor = join(outer, 'repo');
  nestedRepo(checkout, 'a.txt');
  mkdirSync(neighbor);
  return { checkout, neighbor };
}

export function addWorktree(repo: string, name: string, branch: string): string {
  const wt = join(realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-wt-'))), name);
  git(repo, ['worktree', 'add', '-q', '-b', branch, wt]);
  return wt;
}
