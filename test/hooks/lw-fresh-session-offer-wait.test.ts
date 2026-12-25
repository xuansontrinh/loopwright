import { describe, expect, it } from 'vitest';
import { TOLD_TO_WAIT, opening } from './answered-question-fixtures.js';
import { QUESTION, ask, context, contextTask, expectParts, nextStep, questionParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { OPEN_WAIT, PARK_QUESTION, PARK_WAIT, interrupt } from './set-aside-fixtures.js';

/** A task moved on to `stage`, where the user has not answered the offer of a fresh session. */
function offered(stage: string): { repo: string; next: string | undefined } {
  const { repo } = contextTask('review');
  lw(repo, ['stage', stage]);
  const next = nextStep(repo);
  lw(repo, ['await-user', 'fresh session offer']);
  ask(repo, QUESTION);
  return { repo, next };
}

function expectGoesOn({ repo, next }: ReturnType<typeof offered>): void {
  expect(nextStep(repo)).toBe(next);
  expectParts(context(repo, 'main'), [], [TOLD_TO_WAIT, ...questionParts(QUESTION)]);
}

describe('a new session while the fresh session offer has no answer', () => {
  it.each(['test', 'build', 'review', 'done'])('goes on with the next stage, %s', (stage) => {
    expectGoesOn(offered(stage));
  });

  it('gets the question that interrupted the offer, and goes on once that one is answered', () => {
    const task = offered('build');
    interrupt(task.repo);
    expect(opening(task.repo)).toContain(`Waiting on the user: ${PARK_WAIT} — ${TOLD_TO_WAIT}`);
    expectParts(context(task.repo, 'main'), questionParts(PARK_QUESTION), questionParts(QUESTION));
    lw(task.repo, ['resume']);
    expectGoesOn(task);
  });

  it('gets the question asked after the offer', () => {
    const { repo } = offered('build');
    lw(repo, ['await-user', OPEN_WAIT]);
    ask(repo, PARK_QUESTION);
    expect(opening(repo)).toContain(`Waiting on the user: ${OPEN_WAIT} — ${TOLD_TO_WAIT}`);
    expectParts(context(repo, 'main'), questionParts(PARK_QUESTION));
  });
});
