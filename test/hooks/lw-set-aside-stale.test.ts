import { describe, expect, it } from 'vitest';
import { QUESTION, context, contextTask, expectParts, nextStep, questionParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import {
  GOAL_INTAKE_WAIT,
  OPEN_WAIT,
  OVERRIDE_QUESTION,
  OVERRIDE_WAIT,
  asOlderVersionSaved,
  expectOpenQuestion,
  interrupt,
  status,
  waitingTask,
} from './set-aside-fixtures.js';

const MOVES = [
  ['stage', ['stage', 'build']],
  ['reopen', ['reopen', 'test', 'a locked test is wrong']],
  ['verdict', ['verdict', 'fail', '--round', '3']],
] as const;

function expectNothingWaiting(repo: string): void {
  const state = status(repo);
  expect(state.awaitingUser).toBeUndefined();
  expect(state.question).toBeUndefined();
  expect(state.setAside).toBeUndefined();
}

function expectNeverBack(repo: string): void {
  interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
  lw(repo, ['resume']);
  expectNothingWaiting(repo);
  expectParts(context(repo, 'main'), [], ['Waiting on the user', ...questionParts(QUESTION)]);
}

describe.each(MOVES)('a question set aside before %s moves the task on', (_name, move) => {
  it('is cleared and never comes back', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    lw(repo, [...move]);
    expectNothingWaiting(repo);
    expectNeverBack(repo);
  });

  it('is cleared when the older version saved it', () => {
    const repo = waitingTask('review');
    asOlderVersionSaved(repo, { awaitingUser: OPEN_WAIT, question: [QUESTION] });
    lw(repo, [...move]);
    expectNothingWaiting(repo);
    expectNeverBack(repo);
  });
});

describe('a state file the older version wrote during a goal intake', () => {
  it('still holds the open question after an interruption', () => {
    const repo = waitingTask('review');
    asOlderVersionSaved(repo, { awaitingUser: OPEN_WAIT, question: [QUESTION] });
    expectOpenQuestion(repo);
    interrupt(repo);
    expectParts(context(repo, 'main'), questionParts(QUESTION));
    lw(repo, ['resume']);
    expectOpenQuestion(repo);
  });

  it('leaves nothing to wait for after resume when no question was open', () => {
    const { repo } = contextTask('review');
    lw(repo, ['await-user', GOAL_INTAKE_WAIT]);
    asOlderVersionSaved(repo, {});
    lw(repo, ['resume']);
    expectNothingWaiting(repo);
    expect(nextStep(repo)).toBe('Continue /loopwright-review.');
  });
});
