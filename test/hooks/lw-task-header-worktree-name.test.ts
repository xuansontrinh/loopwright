import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addWorktree, makeCheckout } from '../checkout-name-helpers.js';
import { git, makeRepo, runLw } from './helpers.js';

const TASK = 'tasks/t.md';
const taskFile = (root: string) => join(root, '.loopwright', TASK);

/** Has the state tool write a new task in `root` and returns the file's text. */
function createTask(root: string): string {
  const r = runLw(root, ['start', TASK], 'T\n');
  expect(r.code, r.stderr).toBe(0);
  expect(existsSync(taskFile(root))).toBe(true);
  return readFileSync(taskFile(root), 'utf8');
}

function writeTask(root: string, text: string) {
  mkdirSync(dirname(taskFile(root)), { recursive: true });
  writeFileSync(taskFile(root), text);
}

const worktreeLines = (text: string) =>
  text
    .split(/^## /m)[0]!
    .split('\n')
    .filter((l) => l.includes('worktree:'));

function expectRefused(cwd: string, command: string[]) {
  const r = runLw(cwd, command);
  expect(r.code).toBe(1);
  expect(r.stderr).toContain('belongs to the worktree');
}

// Windows does not allow these folder names.
describe.skipIf(process.platform === 'win32')('task header worktree line', () => {
  describe.each([
    ['holds a line break', 're\npo'],
    ['ends in a line break', 'repo\n'],
    ['ends in a space', 'repo '],
  ])('when the folder name %s', (_, name) => {
    it('writes the path quoted on one line and restarts the task', () => {
      const { checkout } = makeCheckout(name);
      expect(worktreeLines(createTask(checkout))).toEqual([`🌿 worktree: ${JSON.stringify(checkout)} (branch main)`]);
      const r = runLw(checkout, ['start', TASK, '--force']);
      expect(r.code, r.stderr).toBe(0);
    });

    it('still refuses the task in another checkout', () => {
      const { checkout, neighbor } = makeCheckout(name);
      git(neighbor, ['init', '-q']);
      writeTask(neighbor, createTask(checkout));
      expectRefused(neighbor, ['start', TASK, '--force']);
    });

    it('adopts the task only in the linked worktree it names', () => {
      const main = makeRepo();
      const wt = addWorktree(main, name, 'feat');
      writeTask(main, createTask(wt));
      rmSync(join(wt, '.loopwright'), { recursive: true });
      expectRefused(addWorktree(main, 'other', 'other'), ['adopt', TASK]);
      const r = runLw(wt, ['adopt', TASK]);
      expect(r.code, r.stderr).toBe(0);
      expect(existsSync(taskFile(wt))).toBe(true);
    });
  });

  it.each(['repo', 'my repo'])('keeps the path unquoted for the folder name %j', (name) => {
    const main = makeRepo();
    const wt = addWorktree(main, name, 'feat');
    expect(worktreeLines(createTask(wt))).toEqual([`🌿 worktree: ${wt} (branch feat)`]);
  });
});
