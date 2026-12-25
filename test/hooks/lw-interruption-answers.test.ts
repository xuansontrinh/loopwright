import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { TOLD_TO_WAIT, opening } from './answered-question-fixtures.js';
import { QUESTION, context, contextTask, expectParts, questionParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import {
  OPEN_WAIT,
  OVERRIDE_QUESTION,
  OVERRIDE_WAIT,
  expectOpenQuestion,
  interrupt,
  waitingTask,
} from './set-aside-fixtures.js';

const REMOTE_WAIT = 'remote operation';
const OVERRULED = 'Commit without the failing hook, this once.';
const PUSH = 'yes: push 1a2b3c4 to the branch work on origin';

const INTERRUPTED: [string, () => string][] = [
  ['nothing else is open', () => contextTask('review').repo],
  ['another question is open', () => waitingTask('review')],
  [
    'a Codex review runs',
    () => {
      const { repo } = contextTask('review');
      lw(repo, ['await-user', 'codex review running']);
      return repo;
    },
  ],
];

const recordDecision = (repo: string) =>
  lw(repo, ['add', 'decision', '--tag', 'asked', '--from', 'User'], `${OVERRULED}\n`);

function sayYesToPush(repo: string): void {
  interrupt(repo, REMOTE_WAIT);
  lw(repo, ['save', 'answer'], `${PUSH}\n`);
}

const toldOfOverride = (repo: string) =>
  lines(opening(repo), /\boverr(ide|ule)/i, /\b(yes|answer|decision)\b/i, /\b(recorded|saved)\b/i);

/** The check that the operation has not run yet may stand in the instructions this line points to. */
const toldOfOperation = (repo: string) =>
  lines(opening(repo), REMOTE_WAIT, /\b(yes|answer)\b/i, /\bsaved\b/i, /remote-operations\.md|\bcheck/i);

const expectStillOpen = (repo: string) =>
  expectParts(context(repo, 'main'), [
    `Waiting on the user: ${OPEN_WAIT} — ${TOLD_TO_WAIT}`,
    ...questionParts(QUESTION),
  ]);

describe('the yes to an override, recorded while the task still waits', () => {
  it.each(INTERRUPTED)('is what the next session acts on when %s', (_name, start) => {
    const repo = start();
    interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    expect(toldOfOverride(repo)).toEqual([]);

    recordDecision(repo);
    expect(toldOfOverride(repo)).not.toEqual([]);
    expect(opening(repo)).not.toContain(`Waiting on the user: ${OVERRIDE_WAIT}`);
    expect(context(repo, 'main')).toContain(OVERRULED);
  });

  it('leaves the question it interrupted open, before and after `resume`', () => {
    const repo = waitingTask('review');
    interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
    recordDecision(repo);
    expectStillOpen(repo);
    lw(repo, ['resume']);
    expectOpenQuestion(repo);
  });
});

describe('a decision recorded outside an override', () => {
  it('leaves the open question waiting for its answer', () => {
    const repo = waitingTask('review');
    recordDecision(repo);
    expectStillOpen(repo);
  });
});

describe('the saved yes to a remote operation', () => {
  it.each(INTERRUPTED)('is what the next session acts on before any `resume` when %s', (_name, start) => {
    const repo = start();
    sayYesToPush(repo);
    expect(toldOfOperation(repo)).not.toEqual([]);
    expect(opening(repo)).not.toContain(`Waiting on the user: ${REMOTE_WAIT}`);
    expect(opening(repo)).not.toMatch(/first run lw\.mjs resume|run lw\.mjs resume, then act/);
    expect(context(repo, 'main')).toContain(PUSH);
  });

  it.each(INTERRUPTED)('is gone after the `resume` that ends the operation when %s', (_name, start) => {
    const repo = start();
    sayYesToPush(repo);
    lw(repo, ['resume']);
    expect(lw(repo, ['saved', 'answers'])).toBe('no saved answers\n');
    expect(context(repo, 'main')).not.toContain(PUSH);
    expect(toldOfOperation(repo)).toEqual([]);
  });

  it('leaves the question it interrupted open, before and after `resume`', () => {
    const repo = waitingTask('review');
    sayYesToPush(repo);
    expectStillOpen(repo);
    lw(repo, ['resume']);
    expectOpenQuestion(repo);
  });

  it('stays through an interruption of its own', () => {
    const repo = waitingTask('review');
    sayYesToPush(repo);
    interrupt(repo);
    lw(repo, ['resume']);
    expect(lw(repo, ['saved', 'answers'])).toContain(PUSH);
    expect(toldOfOperation(repo)).not.toEqual([]);
  });

  it('takes no other saved answer with it', () => {
    const repo = waitingTask('review');
    lw(repo, ['save', 'answer'], 'patch it, the plan holds\n');
    sayYesToPush(repo);
    lw(repo, ['resume']);
    expect(lw(repo, ['saved', 'answers'])).toBe(`Answer to "${OPEN_WAIT}":\npatch it, the plan holds\n`);
    expect(opening(repo)).not.toContain(TOLD_TO_WAIT);
  });
});
