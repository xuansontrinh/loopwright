import { expect } from 'vitest';
import { lw } from './lw-save-helpers.js';
import { MARKS, TAG_ICONS } from './task-file-fixtures.js';

/** Takes a task in Plan through Build and back to Plan. */
export function returnToPlan(repo: string): void {
  lw(repo, ['stage', 'build']);
  lw(repo, ['reopen', 'plan', 'the plan changed']);
}

/** `line` shows entry `id` as replaced by `by`; `keeps` are the parts, such as its label, that stay readable. */
export function expectReplaced(line: string, id: string, text: string, by: string, keeps: string[] = []): void {
  expect(line.trimStart().startsWith(`- ${id} ${MARKS.failed} `), line).toBe(true);
  for (const part of [`~~${text}~~`, `replaced by ${by}`, ...keeps]) expect(line).toContain(part);
  for (const icon of Object.values(TAG_ICONS)) expect(line).not.toContain(icon);
}
