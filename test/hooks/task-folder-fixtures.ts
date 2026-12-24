import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { lines } from '../helpers.js';
import { makeRepo } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { sectionOf, taskText } from './lw-write-helpers.js';
import { label } from './origin-label-fixtures.js';
import { HEADING_ICONS, TASK, layoutTask, startedTask } from './task-file-fixtures.js';

export const PLANNED = label('Planner', 'first plan');

export const folderOf = (task: string) => task.replace(/\.md$/, '');

const FOLDER = folderOf(TASK);
export const DETAILS = `${FOLDER}/decisions.md`;

/** A task the state tool creates, so it has its folder from the start. */
export function newTask(): string {
  const repo = makeRepo();
  lw(repo, ['start', TASK], 'Title\n');
  return repo;
}

/** The same task as `newTask`, all in one file as older versions wrote it. */
function oneFileTask(): string {
  const pending = { tier: 'pending', profile: 'pending', 'two-pass': 'pending', 'fix-round cap': 'pending' };
  const sections = ['Goal', 'Decisions', 'Assumptions', 'Acceptance criteria', 'Review log', 'Open questions'];
  const { repo } = startedTask(
    layoutTask({
      settings: { plan: 'draft', ...pending, checks: 'pending' },
      body: sections.map((name) => `## ${HEADING_ICONS[name]} ${name}\n`).join('\n'),
    }),
  );
  const { worktree, branch, baseCommit } = JSON.parse(lw(repo, ['status']));
  lw(repo, ['set', 'worktree', `${worktree} (branch ${branch})`]);
  lw(repo, ['set', 'base commit', baseCommit]);
  return repo;
}

export const decide = (repo: string, input: string, ...flags: string[]): string =>
  JSON.parse(lw(repo, ['add', 'decision', '--tag', 'asked', ...flags], input)).id;

/** The sub-lines of the decisions `filled` adds, the first one replaced by the third. */
const DECISION_DETAILS = {
  D1: ['reason: old-reason', 'rejected: old-option, because it is slow'],
  D2: ['reason: kept-reason', 'rejected: kept-option, because it is slow'],
  D3: ['reason: new-reason', 'replaces: D1'],
  D4: ['reason: first-slice-reason', 'slice: S1'],
  D5: ['rejected: second-slice-option, because it is slow', 'slice: S2'],
  D6: [],
};
export const DECISION_IDS = Object.keys(DECISION_DETAILS);
export const DETAIL_LINES = Object.values(DECISION_DETAILS).flat();

/** Gives the active task a goal, two slices and the decisions above; `passed` writes both slices as passed. */
function filled(repo: string, passed: boolean): string {
  const slices = [
    '- S1 ⬜ [todo] first — AC1',
    '  - W1 ⬜ first-item',
    '- S2 ⬜ [todo] second — AC2',
    '  - W2 ⬜ second-item',
  ].join('\n');
  lw(repo, ['set', 'tier', 'large']);
  lw(repo, ['section', 'Goal', '--set'], 'Ship the widget.\n');
  lw(repo, ['section', 'Acceptance criteria', '--set'], '- AC1 first-behavior\n- AC2 second-behavior\n');
  lw(repo, ['section', 'Slices', '--set'], passed ? slices.replaceAll('⬜ [todo]', '✅ [passed]') : slices);
  decide(repo, 'old-choice\nreason: old-reason\nrejected: old-option, because it is slow\n');
  decide(repo, 'kept-choice\nreason: kept-reason\nrejected: kept-option, because it is slow\n');
  decide(repo, 'new-choice\nreason: new-reason\n', '--replaces', 'D1');
  decide(repo, 'first-slice-choice\nreason: first-slice-reason\n', '--slice', 'S1');
  decide(repo, 'second-slice-choice\nrejected: second-slice-option, because it is slow\n', '--slice', 'S2');
  decide(repo, 'plain-choice\n');
  return repo;
}

export const listed = (text: string, id: string) => lines(text, new RegExp(`^- ${id}\\b`));

/** The sub-lines in the Decisions section of the main file. */
export const mainDetails = (repo: string) => lines(sectionOf(taskText(repo), 'Decisions')!, /^\s+- /);

function expectDetailsInFolder(repo: string): void {
  expect(existsSync(join(repo, '.loopwright', DETAILS)), `${DETAILS} exists`).toBe(true);
  expect(mainDetails(repo)).toEqual([]);
  expect(listed(taskText(repo), 'D1')).toEqual([]);
}

export function folderTask({ passed = false } = {}): string {
  const repo = filled(newTask(), passed);
  expectDetailsInFolder(repo);
  return repo;
}

/** One task twice: with its details in the folder, and all in one file. */
export const bothLayouts = ({ passed = false } = {}): [folder: string, oneFile: string] => [
  folderTask({ passed }),
  filled(oneFileTask(), passed),
];

export const show = (repo: string, ...ids: string[]) => lw(repo, ['show', ...ids]);

/** The main file followed by every file of its folder. */
export const wholeTask = (repo: string): string =>
  [TASK, ...readdirSync(join(repo, '.loopwright', FOLDER)).map((name) => `${FOLDER}/${name}`)]
    .map((rel) => readFileSync(join(repo, '.loopwright', rel), 'utf8'))
    .join('\n');
