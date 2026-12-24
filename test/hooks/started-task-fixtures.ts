import { join } from 'node:path';
import { plannedTask } from './finished-work-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { TASK } from './lw-write-helpers.js';

/** An active task whose file an older version wrote: no mark of a folder, and no folder. */
export function olderTask(body: string): string {
  const repo = plannedTask(body, { oneFile: true });
  lw(repo, ['set', 'status', 'active']);
  return repo;
}

export const mainFile = (repo: string) => join(repo, '.loopwright', TASK);
