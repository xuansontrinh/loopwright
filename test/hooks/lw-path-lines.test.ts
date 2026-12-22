import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addWorktree, makeCheckout } from '../checkout-name-helpers.js';
import { makeRepo, runLw } from './helpers.js';

const TASK = 'tasks/t.md';
const read = (root: string) => readFileSync(join(root, '.loopwright', TASK), 'utf8');

function lw(cwd: string, args: string[], input?: string) {
  const r = runLw(cwd, args, input);
  expect(r.code, r.stderr).toBe(0);
}

// Windows does not allow these folder names.
describe.skipIf(process.platform === 'win32')('task file lines that hold a path', () => {
  it('keeps the `moved to:` line of an adopted task on one line', () => {
    const main = makeRepo();
    const wt = addWorktree(main, 're\npo', 'feat');
    mkdirSync(join(main, '.loopwright/tasks'), { recursive: true });
    writeFileSync(join(main, '.loopwright', TASK), '# T\n\nstatus: active\nstage: build\n');
    lw(wt, ['adopt', TASK]);
    expect(read(main)).toContain(`\nmoved to: ${JSON.stringify(join(wt, '.loopwright', TASK))}\n`);
    rmSync(wt, { recursive: true });
  });

  it('keeps the worktree path quoted when `branch` rewrites the header', () => {
    const { checkout } = makeCheckout('repo\n');
    lw(checkout, ['start', TASK], 'T\n');
    lw(checkout, ['branch', 'other']);
    expect(read(checkout)).toContain(`worktree: ${JSON.stringify(checkout)} (branch other)\n`);
  });
});
