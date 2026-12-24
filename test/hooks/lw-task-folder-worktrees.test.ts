import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { addWorktree } from '../checkout-name-helpers.js';
import { makeRepo } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { TASK, taskText } from './lw-write-helpers.js';
import { DETAILS, decide, folderOf, show } from './task-folder-fixtures.js';

const WITH_REASON = 'the choice\nreason: it is faster\n';

it('adopt copies the folder of the task with the task file', () => {
  const repo = makeRepo();
  const wt = addWorktree(repo, 'wt', 'feat');
  lw(wt, ['start', TASK], 'Add a widget\n');
  decide(wt, WITH_REASON);
  const shown = show(wt, 'D1');
  // Older versions kept a worktree's task and state in the main checkout.
  for (const part of ['tasks', 'state']) {
    rmSync(join(repo, '.loopwright', part), { recursive: true });
    renameSync(join(wt, '.loopwright', part), join(repo, '.loopwright', part));
  }
  rmSync(join(wt, '.loopwright'), { recursive: true });
  const details = taskText(repo, DETAILS);
  const other = `${folderOf(TASK)}/S1.md`;
  writeFileSync(join(repo, '.loopwright', other), '# First slice\n');

  expect(JSON.parse(lw(wt, ['adopt', TASK]))).toEqual({ task: TASK, state: true });
  expect(taskText(wt, DETAILS)).toBe(details);
  expect(taskText(wt, other)).toBe('# First slice\n');
  expect(show(wt, 'D1')).toBe(shown);
  expect(taskText(repo, DETAILS)).toBe(details);
});

it.each(['Add a widget', 'Shorten README.md'])('tasks lists the task "%s" once and no file of its folder', (title) => {
  const repo = makeRepo();
  const task: string = JSON.parse(lw(repo, ['start'], `${title}\n`)).task;
  decide(repo, WITH_REASON);
  expect(existsSync(join(repo, '.loopwright', folderOf(task), 'decisions.md')), 'decisions.md exists').toBe(true);
  const { inProgress, ...others } = JSON.parse(lw(repo, ['tasks']));
  expect(inProgress.map((t: { task: string }) => t.task)).toEqual([task]);
  expect(Object.values(others).flat()).toEqual([]);
});
