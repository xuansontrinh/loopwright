import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { context, expectParts } from './context-fixtures.js';
import { FLAT_BODY, LARGE_BODY, plannedTask } from './finished-work-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { HEADING_ICONS, TASK, taskText } from './lw-write-helpers.js';
import { nowLine, progressOf } from './task-file-fixtures.js';

const TARGET = 250;

const ENTRIES: Record<string, (n: number) => string> = {
  Decisions: (n) => `- D${n} 🙋 [asked] a choice`,
  Assumptions: (n) => `- A${n} ☑️ [confirmed] a fact`,
  'Follow-ups': () => '- later work',
};

const entries = (section: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${ENTRIES[section]!(i + 1)}\n`).join('');

const lineCount = (text: string) => text.match(/\n/g)!.length;

/** A task of `tier` whose main file has `total` lines, most of them in `section`, before the state tool writes it. */
function taskOfLength(total: number, section: string, tier = 'standard'): string {
  const body = (tier === 'large' ? LARGE_BODY : FLAT_BODY).replace(/## ⚖️ Decisions[\s\S]*?(?=## 🧪)/, '');
  const repo = plannedTask(`${body}\n## ${HEADING_ICONS[section]} ${section}\n\n`);
  lw(repo, ['set', 'tier', tier]);
  const text = taskText(repo);
  writeFileSync(join(repo, '.loopwright', TASK), text + entries(section, total - lineCount(text)));
  expect(lineCount(taskText(repo))).toBe(total);
  lw(repo, ['set', 'tier', tier]);
  return repo;
}

/** The line after the Now line when it warns about the length; the target stands nowhere else in the progress block. */
function warningOf(repo: string): string | undefined {
  const progress = progressOf(taskText(repo));
  const warnings = progress.filter((line) => new RegExp(`\\b${TARGET}\\b`).test(line));
  if (!warnings.length) return undefined;
  const below = progress.slice(progress.indexOf(nowLine(progress)) + 1).find((line) => line.trim());
  expect(warnings).toEqual([below]);
  return below;
}

/** Expects the warning to give the length of the main file, with or without the lines of the warning itself. */
function expectWarning(repo: string, section: string): string {
  const warning = warningOf(repo);
  expect(warning, 'a warning under the Now line').toBeDefined();
  expect(warning).toContain(section);
  const length = lineCount(taskText(repo));
  const numbers = (warning!.replace(/(\d)[,.](?=\d{3}\b)/g, '$1').match(/\d+/g) ?? []).map(Number);
  const given = numbers.filter((n) => n !== TARGET && n <= length && n >= length - 2);
  expect(given, `the length ${length} in: ${warning}`).not.toEqual([]);
  return warning!;
}

it.each([
  ['small', 'Assumptions'],
  ['standard', 'Follow-ups'],
  ['large', 'Decisions'],
])('a %s task over the target has one line with its length, the target and its longest section', (tier, section) => {
  expectWarning(taskOfLength(300, section, tier), section);
});

it('the warning starts at the first line over the target', () => {
  expect(warningOf(taskOfLength(TARGET, 'Follow-ups'))).toBeUndefined();
  expectWarning(taskOfLength(TARGET + 1, 'Follow-ups'), 'Follow-ups');
});

it('the warning is gone with the write that makes the file short, and back with the one that makes it long', () => {
  const repo = taskOfLength(300, 'Follow-ups');
  expectWarning(repo, 'Follow-ups');
  lw(repo, ['section', 'Follow-ups', '--set'], entries('Follow-ups', 1));
  expect(warningOf(repo)).toBeUndefined();
  lw(repo, ['section', 'Assumptions', '--set'], entries('Assumptions', 280));
  expectWarning(repo, 'Assumptions');
});

it('the warning counts the lines of the main file, not the ones kept in the folder', () => {
  const repo = taskOfLength(200, 'Follow-ups');
  const decisions = Array.from({ length: 80 }, (_, i) =>
    [ENTRIES.Decisions!(i + 1), '  - reason: it is faster', '  - rejected: the other, because it is slow', ''].join(
      '\n',
    ),
  ).join('');
  lw(repo, ['section', 'Decisions', '--set'], decisions);
  expect(lineCount(taskText(repo))).toBeLessThan(300);
  expect(expectWarning(repo, 'Follow-ups')).not.toContain('Decisions');
});

it('no starting context prints the warning', () => {
  const repo = taskOfLength(300, 'Follow-ups');
  const warning = expectWarning(repo, 'Follow-ups');
  for (const role of ['main', 'tester', 'implementer', 'reviewer']) {
    const text = context(repo, role);
    expectParts(text, ['Ship the widget.'], [warning.trim()]);
    expect(text, role).not.toMatch(new RegExp(`\\b${TARGET}\\b`));
  }
});
