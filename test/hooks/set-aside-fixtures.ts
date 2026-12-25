import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTION, ask, context, contextTask, expectParts, questionParts } from './context-fixtures.js';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';

export const OPEN_WAIT = 'go back to Plan or patch';
export const PARK_WAIT = 'parking follow-up work';
export const OVERRIDE_WAIT = 'override';
export const GOAL_INTAKE_WAIT = 'handing a new goal to a new worktree';

const questionOf = (question: string, label: string, description: string) => ({
  ...QUESTION,
  question,
  options: [{ label, description }],
});

export const PARK_QUESTION = questionOf(
  'Does the found work block the current task?',
  'It does not block',
  'The found work waits for its own session.',
);

export const OVERRIDE_QUESTION = questionOf(
  'Skip the check although it can hide a defect?',
  'Skip it this once',
  'The next time the check runs again.',
);

type Question = typeof QUESTION;

/** A task in `stage` with a question to the user that has no answer yet. */
export function waitingTask(stage: 'test' | 'build' | 'review' | 'done'): string {
  const { repo } = contextTask(stage === 'done' ? 'review' : stage);
  if (stage === 'done') lw(repo, ['stage', 'done']);
  lw(repo, ['await-user', OPEN_WAIT]);
  ask(repo, QUESTION);
  return repo;
}

/** The exit code is not checked: when the state tool refuses the wait, the test shows what became of the open question. */
export function interrupt(repo: string, reason = PARK_WAIT, question: Question = PARK_QUESTION): void {
  runLw(repo, ['await-user', '--aside', reason]);
  ask(repo, question);
}

export function expectOpenQuestion(repo: string): void {
  expectParts(
    context(repo, 'main'),
    [`Waiting on the user: ${OPEN_WAIT}`, ...questionParts(QUESTION)],
    [PARK_QUESTION, OVERRIDE_QUESTION].flatMap(questionParts),
  );
}

export const status = (repo: string) => JSON.parse(lw(repo, ['status']));

/** Rewrites the state as a goal intake in the version before `--aside` saved it, with at most one wait set aside. */
export function asOlderVersionSaved(repo: string, setAside: { awaitingUser?: string; question?: Question[] }): void {
  const folder = join(repo, '.loopwright/state');
  const file = join(
    folder,
    readdirSync(folder).find((name) => name.endsWith('.json'))!,
  );
  const { question: _, ...state } = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...state, awaitingUser: GOAL_INTAKE_WAIT, setAside }, null, 2));
}
