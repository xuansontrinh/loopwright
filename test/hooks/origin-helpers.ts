import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from './helpers.js';

/** Gives `repo` a new bare origin that `branch` tracks, and returns a second clone of it on that branch. */
export function cloneOfNewOrigin(repo: string, branch = 'main'): string {
  const origin = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-origin-')));
  git(origin, ['init', '-q', '--bare', '-b', 'main']);
  git(repo, ['remote', 'add', 'origin', origin]);
  git(repo, ['push', '-q', '-u', 'origin', branch]);
  const other = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-clone-')));
  git(other, ['clone', '-q', '-b', branch, origin, '.']);
  return other;
}
