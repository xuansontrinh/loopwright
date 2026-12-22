import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addWorktree } from '../checkout-name-helpers.js';
import { makeRepo, runLw } from './helpers.js';

function writeTask(root: string) {
  mkdirSync(join(root, '.loopwright/tasks'), { recursive: true });
  writeFileSync(join(root, '.loopwright/tasks/t.md'), '# T\n\nstatus: active\nstage: build\n\n## Goal\n\nG\n');
}

// Windows does not allow these folder names.
describe.skipIf(process.platform === 'win32')('tasks with an unusual linked worktree folder name', () => {
  it.each([
    ['holds a line break', 'w\nt'],
    ['ends in a line break', 'wt\n'],
    ['ends in a space', 'wt '],
  ])('lists every worktree task when a folder name %s', (_, name) => {
    const main = makeRepo();
    const odd = addWorktree(main, name, 'odd');
    const plain = addWorktree(main, 'plain', 'plain');
    for (const root of [main, odd, plain]) writeTask(root);
    const r = runLw(odd, ['tasks']);
    expect(r.code, r.stderr).toBe(0);
    const listed = JSON.parse(r.stdout).inProgress.map((t: Record<string, unknown>) => ({
      worktree: t['worktree'],
      branch: t['branch'],
      task: t['task'],
      current: t['current'],
    }));
    expect(listed).toHaveLength(3);
    expect(listed).toEqual(
      expect.arrayContaining([
        { worktree: main, branch: 'main', task: 'tasks/t.md', current: false },
        { worktree: odd, branch: 'odd', task: 'tasks/t.md', current: true },
        { worktree: plain, branch: 'plain', task: 'tasks/t.md', current: false },
      ]),
    );
  });
});
