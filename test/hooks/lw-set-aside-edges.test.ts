import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { QUESTION, ask, context, contextTask, expectParts, nextStep, questionParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { precompact } from './precompact-helpers.js';
import { refusesWith } from './refusal-helpers.js';
import {
  GOAL_INTAKE_WAIT,
  OPEN_WAIT,
  OVERRIDE_QUESTION,
  OVERRIDE_WAIT,
  PARK_QUESTION,
  PARK_WAIT,
  expectOpenQuestion,
  interrupt,
  status,
  waitingTask,
} from './set-aside-fixtures.js';

describe('await-user --aside', () => {
  it('needs a reason', () => {
    refusesWith(waitingTask('review'), ['await-user', '--aside'], /usage: await-user \[--aside\] "<reason>"/);
  });

  it('leaves the task file as it is while Codex reviews, so its run sees no change', () => {
    const { repo, file } = contextTask('review');
    lw(repo, ['await-user', 'codex review running']);
    const before = readFileSync(file, 'utf8');
    interrupt(repo);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('keeps an interruption with the same reason as the running one', () => {
    const repo = waitingTask('review');
    interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    interrupt(repo, OVERRIDE_WAIT, PARK_QUESTION);
    lw(repo, ['resume']);
    expect(status(repo)).toMatchObject({ awaitingUser: OVERRIDE_WAIT, question: [OVERRIDE_QUESTION] });
  });

  it('shows its own question after the user chose a fresh session, whose wait then comes back', () => {
    const { repo } = contextTask('review');
    lw(repo, ['await-user', 'switching to a fresh session']);
    interrupt(repo);
    expectParts(context(repo, 'main'), [`Waiting on the user: ${PARK_WAIT}`, ...questionParts(PARK_QUESTION)]);
    lw(repo, ['resume']);
    expect(status(repo).awaitingUser).toBe('switching to a fresh session');
  });
});

describe('a new session during an interruption', () => {
  it.each([
    ['one', 'once', () => {}],
    ['two', '2 times', (repo: string) => interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION)],
  ])('is told how to end %s before the original question', (_name, times, more) => {
    const repo = waitingTask('review');
    interrupt(repo);
    more(repo);
    expect(context(repo, 'main')).toContain(`first run lw.mjs resume ${times} `);
    lw(repo, ['resume']);
    if (times !== 'once') lw(repo, ['resume']);
    expectOpenQuestion(repo);
    expect(context(repo, 'main')).not.toContain('Interrupted by');
  });

  it('is told to end a newer interruption before it acts on the yes to an older one', () => {
    const repo = waitingTask('review');
    interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    lw(repo, ['add', 'decision', '--tag', 'asked'], 'Skip the check this once.\n');
    interrupt(repo);
    expect(context(repo, 'main')).toMatch(
      /Interrupted by: parking follow-up work\..* first run lw\.mjs resume once to end it, then go on with the yes below\.\nThe user's yes to an override is recorded/,
    );
  });

  it('gets the interruption in the compaction note next to the original question', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    expect(precompact(repo).stdout).toContain(`Waiting on the user: ${OPEN_WAIT}\nInterrupted by: ${PARK_WAIT}\n`);
  });
});

describe('a goal intake', () => {
  const inIntake = () => {
    const repo = waitingTask('review');
    interrupt(repo, GOAL_INTAKE_WAIT);
    return repo;
  };

  it('ends with the answer to the question it set aside', () => {
    const repo = inIntake();
    lw(repo, ['resume']);
    expect(nextStep(repo)).toBe('Continue /loopwright-review.');
  });

  it('inside another interruption ends together with it, and the original question comes back', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    interrupt(repo, GOAL_INTAKE_WAIT, OVERRIDE_QUESTION);
    expect(context(repo, 'main')).toContain('first run lw.mjs resume once ');
    lw(repo, ['resume']);
    expect(status(repo).awaitingUser).toBe(OPEN_WAIT);
    expectOpenQuestion(repo);
  });

  it('goes on after an interruption of its own', () => {
    const repo = inIntake();
    interrupt(repo);
    lw(repo, ['resume']);
    expect(status(repo).awaitingUser).toBe(GOAL_INTAKE_WAIT);
    expectOpenQuestion(repo);
  });

  it('gives way to the next question of the task, which replaces the one set aside', () => {
    const repo = inIntake();
    lw(repo, ['await-user', 'the hand fix, then /loopwright-review again']);
    ask(repo, PARK_QUESTION);
    expectParts(context(repo, 'main'), questionParts(PARK_QUESTION), [OPEN_WAIT, ...questionParts(QUESTION)]);
    lw(repo, ['resume']);
    expect(status(repo).awaitingUser).toBeUndefined();
  });
});
