import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nextStep } from './context-fixtures.js';
import {
  FLAT_BODY,
  LARGE_BODY,
  type Run,
  built,
  passed,
  plannedTask,
  reviewed,
  runIn,
} from './finished-work-fixtures.js';
import { TASK, sectionOf, taskText } from './lw-write-helpers.js';
import { HARD_BREAK } from './progress-trail-fixtures.js';
import { progressOf } from './task-file-fixtures.js';
import { folderOf } from './task-folder-fixtures.js';

const PICKED = 'src/one.ts:9 — picked-minor; proof';

/** The final review has passed; the user includes the siblings and picks a minor finding, and the task still waits. */
function bothAnswered(body: string, oneFile: boolean) {
  const repo = plannedTask(body, { oneFile });
  const run = runIn(repo);
  if (body === LARGE_BODY)
    for (const slice of ['S1', 'S2']) {
      built(run, slice);
      passed(run, slice);
    }
  else built(run);
  reviewed(run, 'pass', body === LARGE_BODY ? 'whole' : undefined, ['minor', PICKED]);
  run(['await-user', 'siblings and minor findings']);
  run(['add', 'minor-answer'], `1 to fix\n${PICKED}\n`);
  run(['add', 'scope-change'], 'siblings included\n');
  return { repo, run };
}

function goBackToPlan(run: Run, ...slice: string[]) {
  run(['resume']);
  run(['reopen', 'plan', 'include the siblings and the picked minor finding', ...slice]);
  run(['add', 'work-item', ...slice], 'picked-item\n');
}

const workItems = (repo: string, section: string) =>
  sectionOf(taskText(repo), section)!.replace(/\[from [^\]]*\] /g, '');

const trail = (repo: string) =>
  progressOf(taskText(repo))
    .filter((l) => l && !l.includes('Now:'))
    .map((l) => l.replace(HARD_BREAK, ''));

function expectNoMinorFixes(repo: string) {
  expect(taskText(repo)).not.toMatch(/minor[- ]fixes/i);
  expect(existsSync(join(repo, '.loopwright', folderOf(TASK), 'minor-fixes.md'))).toBe(false);
}

function expectNothingLeftToSendOn({ repo, run }: ReturnType<typeof bothAnswered>) {
  expect(nextStep(repo)).toBe('Run /loopwright-done.');
  expect(run(['log', 'answer'])).toContain(PICKED);
}

describe.each([
  ['with a folder', false],
  ['in one file', true],
])('a picked minor finding built together with included siblings, on a task %s', (_name, oneFile) => {
  it('is ordinary work of the new plan on a task without slices', () => {
    const s = bothAnswered(FLAT_BODY, oneFile);
    expect(nextStep(s.repo)).toMatch(/go-back to Plan/);

    goBackToPlan(s.run);
    expect(workItems(s.repo, 'Work items')).toMatch(/^- W3 ⬜ picked-item$/m);
    expectNoMinorFixes(s.repo);

    built(s.run);
    expect(progressOf(taskText(s.repo))[0]).toMatch(/^\*\*Now: Build\*\*/);

    reviewed(s.run, 'pass', undefined);
    expect(trail(s.repo)).toEqual([
      'Plan ✅ → Test ✅ → Build ✅ → Review ✅ → ↩️ Plan ✅ → Test ✅ → Build ✅ → Review ✅',
    ]);
    expectNoMinorFixes(s.repo);
    expectNothingLeftToSendOn(s);
  });

  it('is ordinary work of the reopened slice on a large task, and later fix rounds are whole-branch work', () => {
    const s = bothAnswered(LARGE_BODY, oneFile);
    expect(nextStep(s.repo)).toMatch(/go-back to Plan/);

    goBackToPlan(s.run, '--slice', 'S1');
    expect(workItems(s.repo, 'Slices')).toMatch(/^- S1 .*\n(?: {2}.*\n)* {2}- W4 ⬜ picked-item$/m);
    expectNoMinorFixes(s.repo);

    built(s.run, 'S1');
    passed(s.run, 'S1');
    reviewed(s.run, 'fail', 'whole');
    s.run(['add', 'work-item', '--slice', 'whole'], 'fix-round-item\n');
    expect(workItems(s.repo, 'Slices')).toMatch(/^- Whole branch\n {2}- W5 ⬜ fix-round-item$/m);

    s.run(['stage', 'build']);
    reviewed(s.run, 'pass', 'whole');
    expect(trail(s.repo).at(-1)).toBe('🧩 **whole branch:** Review ✅ → Review ❌ → Build ✅ → Review ✅');
    expectNoMinorFixes(s.repo);
    expectNothingLeftToSendOn(s);
  });
});
