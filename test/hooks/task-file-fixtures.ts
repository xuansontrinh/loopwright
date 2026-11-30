import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { makeRepo, runLw } from './helpers.js';

export const SETTING_ICONS: Record<string, string> = {
  kind: '🏷️',
  status: '🚦',
  stage: '📍',
  plan: '📋',
  tier: '📐',
  profile: '🎚️',
  'two-pass': '👀',
  'fix-round cap': '🔧',
  checks: '🔬',
  worktree: '🌿',
  'base commit': '⚓',
  'found while': '🔗',
  blocks: '⛔',
};

export const HEADING_ICONS: Record<string, string> = {
  Goal: '🎯',
  Decisions: '⚖️',
  Assumptions: '🔎',
  'Acceptance criteria': '🧪',
  Slices: '🧩',
  'Review log': '🔁',
  'Open questions': '❓',
  'Notes for Done': '🗒️',
  'Follow-ups': '📌',
  'Bug report': '🐞',
  'Root cause': '🌱',
  Evidence: '📎',
};

export const TAG_ICONS: Record<string, string> = {
  asked: '🙋',
  'batch-confirmed': '☑️',
  overridden: '✏️',
  confirmed: '☑️',
  todo: '⬜',
  tested: '🧪',
  passed: '✅',
};

export const MARKS = { finished: '✅', running: '▶️', paused: '⏸️', notStarted: '⬜', skipped: '⏭️' };

export const PROGRESS_OPEN = '<!-- loopwright progress: written by the state tool, edits are overwritten -->';
export const PROGRESS_CLOSE = '<!-- /loopwright progress -->';
export const STALE_PROGRESS = `${PROGRESS_OPEN}\nstale\n${PROGRESS_CLOSE}`;

const PROGRESS_BLOCK = /<!-- loopwright progress[^\n]*-->[\s\S]*?<!-- \/loopwright progress -->\n*/;

/** The lines between the two progress markers, markers excluded. */
export function progressOf(text: string): string[] {
  const m = /<!-- loopwright progress[^\n]*-->\r?\n([\s\S]*?)<!-- \/loopwright progress -->/.exec(text);
  expect(m, 'progress markers in the task file').not.toBeNull();
  return m![1]!.split(/\r?\n/);
}

/** The file with the progress block and the blank lines after it cut out. */
export const withoutProgress = (text: string): string => text.replace(PROGRESS_BLOCK, '');

/** A progress line for a stage: `- <mark> [**]<Stage>[**] ...`. */
export const stageLine = (lines: string[], stage: string): string => {
  const line = lines.find((l) => new RegExp(`^- \\S+ (?:\\*\\*)?${stage}\\b`).test(l));
  expect(line, `progress line for ${stage}`).toBeDefined();
  return line!;
};

export const nowLine = (lines: string[]): string => {
  const line = lines.find((l) => l.includes('Now:'));
  expect(line, 'progress Now line').toBeDefined();
  return line!;
};

const DEFAULT_SETTINGS: Record<string, string> = {
  kind: 'feature',
  status: 'active',
  stage: 'plan',
  plan: 'confirmed',
  tier: 'standard',
  profile: 'thorough',
  'two-pass': 'off',
  'fix-round cap': '3',
  checks: '`npm test`',
};

export const DEFAULT_BODY = `## 🎯 Goal

Ship the widget.

## ⚖️ Decisions

- D1 🙋 [asked] choose the first option
  - rejected: the second option, because it is slower
- D2 ☑️ [batch-confirmed] keep the defaults

## 🧪 Acceptance criteria

- AC1 the widget ships
  - interface: src/widget.ts
  - test: test/widget.test.ts

## 🔁 Review log

## ❓ Open questions
`;

/**
 * A task file in the new layout: progress block under the title, then the settings in a yaml fence.
 * A `null` setting leaves the line out; `plainSettings` writes them as bare lines with no fence and no icons.
 */
export function layoutTask(
  opts: {
    settings?: Record<string, string | null>;
    body?: string;
    progress?: string | null;
    plainSettings?: boolean;
  } = {},
): string {
  const merged = { ...DEFAULT_SETTINGS, ...opts.settings };
  const keys = Object.keys(merged).filter((k) => merged[k] !== null);
  const progress = opts.progress === undefined ? STALE_PROGRESS : opts.progress;
  const head = progress ? `# Title\n\n${progress}\n\n` : '# Title\n\n';
  const settings = opts.plainSettings
    ? keys.map((k) => `${k}: ${merged[k]}`).join('\n')
    : `\`\`\`yaml\n${keys.map((k) => `${SETTING_ICONS[k] ?? ''} ${k}: ${merged[k]}`.trim()).join('\n')}\n\`\`\``;
  return `${head}${settings}\n\n${opts.body ?? DEFAULT_BODY}`;
}

export const TASK = 'tasks/t.md';

/** A repo with `content` as the task file, started. */
export function startedTask(content: string, task = TASK): { repo: string; file: string } {
  const repo = makeRepo();
  const file = join(repo, '.loopwright', task);
  writeFileSync(file, content);
  expect(runLw(repo, ['start', task]).code).toBe(0);
  return { repo, file };
}

export const canBlockWrites = process.platform !== 'win32' && process.getuid?.() !== 0;
