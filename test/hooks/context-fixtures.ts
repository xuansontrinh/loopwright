import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect } from 'vitest';
import { lines } from '../helpers.js';
import { git, isolatedEnv } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';

export const GOAL = ['Ship the widget to every reader.', 'It must also work offline.', '- keep the old links'];

export const BUG_REPORT = [
  'Observed: the widget shows a blank page',
  'expected: the last saved text',
  '',
  'Steps to reproduce:',
  '1. open a link',
  '2. go offline',
  '',
  "    TypeError: cannot read 'text' of `$HOME/cache`",
].join('\n');

export const ROOT_CAUSE = [
  'src/widget.ts:42 - the cache is read before it is filled.',
  '',
  '- the second load hides it',
].join('\n');

const DECISIONS = [
  '- D1 🙋 [asked] first-cache-choice',
  '- D2 🙋 [asked] unlabeled-choice',
  '  - rejected: rejected-option-text, because it is slower',
  '- D3 🙋 [asked] second-cache-choice',
  '  - replaces: D1',
  '- D4 ☑️ [batch-confirmed] first-slice-choice',
  '  - slice: S1',
  '- D5 ☑️ [batch-confirmed] second-slice-choice',
  '  - slice: S2',
  '- D6 ☑️ [batch-confirmed] third-slice-choice',
  '  - slice: S3',
];

const STAGES = ['plan', 'test', 'build', 'review'] as const;
type Stage = (typeof STAGES)[number];

/**
 * A large task brought to `stage`, with its second slice current;
 * `whole` marks every slice passed, so Build and Review work on the whole branch.
 */
export function contextTask(
  stage: Stage,
  { whole = false, fix = false, goal = GOAL.join('\n\n'), extraDecisions = [] as string[] } = {},
): { repo: string; file: string } {
  const passed = '✅ [passed]';
  const second = whole ? passed : stage === 'plan' || stage === 'test' ? '⬜ [todo]' : '🧪 [tested]';
  const bug = fix ? `## 🐞 Bug report\n\n${BUG_REPORT}\n\n## 🌱 Root cause\n\n${ROOT_CAUSE}\n\n` : '';
  const body = `## 🎯 Goal

${goal}

${bug}## ⚖️ Decisions

${[...DECISIONS, ...extraDecisions].join('\n')}

## 🔎 Assumptions

- A1 ☑️ [confirmed] assumed-fact — evidence-text

## 🧪 Acceptance criteria

- AC1 first-slice-behavior
  - interface: src/one.ts
  - test: test/one.test.ts
- AC2 second-slice-behavior
  - interface: src/two.ts
  - test: test/two.test.ts
- AC3 also-second-behavior
- AC4 third-slice-behavior
  - interface: src/four.ts

## 🧩 Slices

- S1 ${passed} first — AC1
  - W1 ✅ first-done-item
- S2 ${second} second — AC2, AC3
  - W2 ✅ second-done-item
  - W3 ⬜ second-open-item
- S3 ${whole ? passed : '⬜ [todo]'} third — AC4
  - W4 ${whole ? '✅' : '⬜'} third-open-item

## 🔁 Review log

- R1 S1: fail — 1 blocking, 1 undecided, 0 dropped — round-one-summary
  - U1 src/a.ts:3: fix — first-finding-reason
  - U2 src/b.ts:7: dismissed — second-finding-reason
  - Sibling src/c.ts:9 — sibling-reason
- R2 S1: pass — 0 blocking, 0 undecided, 0 dropped — round-two-summary

## ❓ Open questions

- pending-question-text? — pending

## 🗒️ Notes for Done

- D99 copied-line that is not a decision
`;
  const settings = { kind: fix ? 'fix' : 'feature', tier: 'large', checks: '`npm run verify-all`' };
  const task = startedTask(layoutTask({ settings, body }));
  lw(task.repo, ['set', 'base commit', git(task.repo, ['rev-parse', 'HEAD']).trim()]);
  for (const step of STAGES.slice(1, STAGES.indexOf(stage) + 1)) lw(task.repo, ['stage', step]);
  return task;
}

export const context = (repo: string, ...args: string[]) => lw(repo, ['context', ...args]);

export const nextStep = (repo: string) => context(repo, 'main').split('\n')[2];

/** The lines naming `id` apart from a `replaces:` label, so a left-out decision counts only when it is listed. */
export const listing = (text: string, id: string) =>
  lines(text, new RegExp(`\\b${id}\\b`)).filter((l) => !l.includes('replaces:'));

export function expectParts(text: string, present: string[], absent: string[] = []): void {
  for (const part of present) expect(text).toContain(part);
  for (const part of absent) expect(text).not.toContain(part);
}

const QUESTION_HOOK = resolve(__dirname, '../../content/hooks/plain-questions.mjs');

export const QUESTION = {
  question: 'Which way should the widget report a problem?\nThe readers see the message.',
  header: 'Report',
  multiSelect: false,
  options: [
    { label: 'Stop with a message', description: 'The check ends the run and prints what went wrong.' },
    { label: 'Warn and go on', description: `The check warns and the run continues, ${'and so on, '.repeat(40)}end.` },
  ],
};

export const questionParts = (q: typeof QUESTION) => [
  ...q.question.split('\n'),
  ...q.options.flatMap((o) => [o.label, o.description]),
];

/** Runs the question hook as Claude Code does before an AskUserQuestion call. */
export function ask(repo: string, ...questions: (typeof QUESTION)[]) {
  const r = spawnSync('node', [QUESTION_HOOK, '--tool', 'claude'], {
    cwd: repo,
    input: JSON.stringify({
      cwd: repo,
      hook_event_name: 'PreToolUse',
      tool_name: 'AskUserQuestion',
      tool_input: { questions },
    }),
    encoding: 'utf8',
    env: isolatedEnv(),
  });
  expect(r.status, r.stderr).toBe(0);
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}
