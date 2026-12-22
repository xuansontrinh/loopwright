import { describe, expect, it } from 'vitest';
import { QUESTION, ask, context, contextTask, expectParts, questionParts } from './context-fixtures.js';
import { blockReason } from './helpers.js';
import { lw } from './lw-save-helpers.js';

const SECOND = {
  ...QUESTION,
  question: 'Which name should the widget have?',
  options: [
    { label: 'Keep the old name', description: 'Readers already know it.' },
    { label: 'Pick a new name', description: 'It says what the widget does.' },
  ],
};

function waiting(reason = 'marker-waiting-reason'): string {
  const { repo } = contextTask('build');
  lw(repo, ['await-user', reason]);
  return repo;
}

describe('a question asked while loopwright waits for the user', () => {
  it('is printed in full with its options', () => {
    const repo = waiting();
    expect(ask(repo, QUESTION, SECOND).stdout).toBe('');
    expectParts(context(repo, 'main'), [...questionParts(QUESTION), ...questionParts(SECOND)]);
  });

  it('is no longer printed after resume', () => {
    const repo = waiting();
    ask(repo, QUESTION);
    expectParts(context(repo, 'main'), questionParts(QUESTION));
    lw(repo, ['resume']);
    expectParts(context(repo, 'main'), [], [...questionParts(QUESTION), 'marker-waiting-reason']);
  });

  it('is not printed for a later wait that asked none', () => {
    const repo = waiting();
    ask(repo, QUESTION);
    lw(repo, ['stage', 'review']);
    lw(repo, ['await-user', 'later-reason']);
    expectParts(context(repo, 'main'), ['later-reason'], questionParts(QUESTION));
  });
});

describe('without a saved question', () => {
  it('prints the short waiting reason', () => {
    expect(context(waiting(), 'main')).toContain('marker-waiting-reason');
  });

  it('does not keep a question asked before the wait began', () => {
    const { repo } = contextTask('build');
    ask(repo, QUESTION);
    lw(repo, ['await-user', 'marker-waiting-reason']);
    expectParts(context(repo, 'main'), ['marker-waiting-reason'], questionParts(QUESTION));
  });

  it('does not keep a question that was sent back for a rewrite', () => {
    const repo = waiting();
    const bare = { ...QUESTION, question: 'Should the widget follow D2?' };
    expect(blockReason(ask(repo, bare))).not.toBeNull();
    expectParts(context(repo, 'main'), ['marker-waiting-reason'], ['Should the widget follow', 'Stop with a message']);
  });
});
