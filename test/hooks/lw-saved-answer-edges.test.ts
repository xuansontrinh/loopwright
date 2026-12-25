import { describe, expect, it } from 'vitest';
import { TOLD_TO_WAIT, opening } from './answered-question-fixtures.js';
import { ask, context, expectParts, questionParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { precompact } from './precompact-helpers.js';
import {
  GOAL_INTAKE_WAIT,
  OPEN_WAIT,
  PARK_QUESTION,
  expectOpenQuestion,
  interrupt,
  waitingTask,
} from './set-aside-fixtures.js';

const ANSWER = 'patch it, the plan holds';

function answeredTask(): string {
  const repo = waitingTask('review');
  lw(repo, ['save', 'answer'], `${ANSWER}\n`);
  return repo;
}

function expectAnswered(repo: string) {
  expect(opening(repo)).toContain('answer is saved');
  expect(opening(repo)).not.toContain(TOLD_TO_WAIT);
}

describe('a wait with a saved answer', () => {
  it('is open again once the next question is asked in it, next to the first answer', () => {
    const repo = answeredTask();
    ask(repo, PARK_QUESTION);
    expectParts(context(repo, 'main'), [
      `Waiting on the user: ${OPEN_WAIT} — ${TOLD_TO_WAIT}`,
      ...questionParts(PARK_QUESTION),
      ANSWER,
    ]);
  });

  it('is still answered after other work interrupted it', () => {
    const repo = answeredTask();
    interrupt(repo);
    lw(repo, ['resume']);
    expectAnswered(repo);
  });

  it('is the one set aside when the answer comes while a goal is handed to a new worktree', () => {
    const repo = waitingTask('review');
    lw(repo, ['await-user', GOAL_INTAKE_WAIT]);
    expectOpenQuestion(repo);
    lw(repo, ['save', 'answer'], `${ANSWER}\n`);
    expectAnswered(repo);
    expect(lw(repo, ['saved', 'answers'])).toContain(`Answer to "${OPEN_WAIT}":\n${ANSWER}`);
  });

  it('is not named as waiting in the compaction instructions', () => {
    const repo = waitingTask('review');
    expect(precompact(repo).stdout).toContain('Waiting on the user');
    lw(repo, ['save', 'answer'], `${ANSWER}\n`);
    expect(precompact(repo).stdout).not.toContain('Waiting on the user');
  });

  it('keeps the wait of the fix-round cap, which its own command ends', () => {
    const repo = waitingTask('review');
    lw(repo, ['await-user', 'the fix-round cap is reached']);
    lw(repo, ['save', 'answer'], `${ANSWER}\n`);
    expect(opening(repo)).toContain(TOLD_TO_WAIT);
  });
});

describe('saved answers', () => {
  it.each([
    ['a go-back', ['reopen', 'plan', 'the approach is wrong']],
    ['marking the slice as passed', ['mark', 'S2', 'passed']],
  ])('are dropped by %s', (_name, command) => {
    const repo = answeredTask();
    lw(repo, ['resume']);
    lw(repo, command);
    expect(lw(repo, ['saved', 'answers'])).toBe('no saved answers\n');
  });

  it('stay when a work item is marked as done', () => {
    const repo = answeredTask();
    lw(repo, ['mark', 'W3', 'done']);
    expect(lw(repo, ['saved', 'answers'])).toContain(ANSWER);
  });
});
