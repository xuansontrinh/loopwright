import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUESTION, ask, context, contextTask, expectParts, nextStep, questionParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { precompact } from './precompact-helpers.js';
import { nowOf } from './progress-trail-fixtures.js';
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
import { progressOf } from './task-file-fixtures.js';

const CODEX_WAIT = 'codex review running';

describe.each(['test', 'build', 'review', 'done'] as const)('a question open in %s', (stage) => {
  it('is open again with its options after an interruption', () => {
    const repo = waitingTask(stage);
    interrupt(repo);
    lw(repo, ['resume']);
    expectOpenQuestion(repo);
  });

  it('stays open after a new goal was handed over', () => {
    const repo = waitingTask(stage);
    interrupt(repo, GOAL_INTAKE_WAIT);
    expectOpenQuestion(repo);
  });
});

describe('a session that ends during an interruption', () => {
  it('leaves the original question to the next one', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    expectParts(context(repo, 'main'), [OPEN_WAIT, ...questionParts(QUESTION)]);
  });

  it('leaves the original question to the next one after a second interruption inside the first', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    expectParts(context(repo, 'main'), [OPEN_WAIT, ...questionParts(QUESTION)]);
  });

  it('leaves the original question to the next one when a new goal is handed over inside the interruption', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    interrupt(repo, GOAL_INTAKE_WAIT, OVERRIDE_QUESTION);
    expectParts(context(repo, 'main'), [OPEN_WAIT, ...questionParts(QUESTION)]);
  });
});

const RUNNING_INTERRUPTIONS: [string, string, (repo: string) => void][] = [
  ['an interruption', PARK_WAIT, (repo) => interrupt(repo)],
  [
    'a second interruption inside the first',
    OVERRIDE_WAIT,
    (repo) => {
      interrupt(repo);
      interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    },
  ],
  [
    'a goal intake started without --aside',
    GOAL_INTAKE_WAIT,
    (repo) => {
      lw(repo, ['await-user', GOAL_INTAKE_WAIT]);
    },
  ],
];

describe.each(RUNNING_INTERRUPTIONS)('during %s, the original question', (_name, running, start) => {
  const interrupted = () => {
    const repo = waitingTask('review');
    start(repo);
    expect(status(repo).awaitingUser).toBe(running);
    return repo;
  };

  it('is named in the Now line of the task file', () => {
    const repo = interrupted();
    const file = join(repo, '.loopwright', status(repo).task);
    expect(nowOf(progressOf(readFileSync(file, 'utf8')))).toContain(OPEN_WAIT);
  });

  it('is named in the compaction note', () => {
    expect(precompact(interrupted()).stdout).toContain(OPEN_WAIT);
  });
});

describe('resume', () => {
  it('brings back the wait that was interrupted last, then the one before it', () => {
    const repo = waitingTask('review');
    interrupt(repo);
    interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    lw(repo, ['resume']);
    expect(status(repo)).toMatchObject({ awaitingUser: PARK_WAIT, question: [PARK_QUESTION] });
    expectParts(context(repo, 'main'), questionParts(QUESTION));
    lw(repo, ['resume']);
    expect(status(repo)).toMatchObject({ awaitingUser: OPEN_WAIT, question: [QUESTION] });
    expectOpenQuestion(repo);
    lw(repo, ['resume']);
    expect(nextStep(repo)).toBe('Continue /loopwright-review.');
  });

  it('brings back the wait for a running Codex review', () => {
    const { repo } = contextTask('review');
    lw(repo, ['await-user', CODEX_WAIT]);
    const running = nextStep(repo);
    interrupt(repo);
    lw(repo, ['resume']);
    expect(status(repo).awaitingUser).toBe(CODEX_WAIT);
    expect(nextStep(repo)).toBe(running);
    expectParts(context(repo, 'main'), [], questionParts(PARK_QUESTION));
  });
});

describe('await-user --aside', () => {
  it.each([
    ['before', ['--aside', PARK_WAIT]],
    ['after', [PARK_WAIT, '--aside']],
  ])('is an ordinary wait when no question is open, with the flag %s the reason', (_place, args) => {
    const { repo } = contextTask('review');
    lw(repo, ['await-user', ...args]);
    ask(repo, PARK_QUESTION);
    expectParts(context(repo, 'main'), [`Waiting on the user: ${PARK_WAIT}`, ...questionParts(PARK_QUESTION)]);
    lw(repo, ['resume']);
    expect(nextStep(repo)).toBe('Continue /loopwright-review.');
  });
});
