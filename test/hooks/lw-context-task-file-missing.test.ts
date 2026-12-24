import { rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { QUESTION, ask, context, contextTask, expectParts, questionParts } from './context-fixtures.js';
import { blockReason } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { restore } from './restore-helpers.js';
import { run } from './stop-gate-helpers.js';
import { TASK } from './task-file-fixtures.js';

// The shared question offers "Stop with a message", which would pass for the instruction to stop.
const WHERE_TO_SAVE = {
  ...QUESTION,
  question: 'Where should the widget keep its text?',
  options: [
    { label: 'In the browser', description: 'It works offline.' },
    { label: 'On the server', description: 'Every device shows the same text.' },
  ],
};

/** The first line names the active task whether or not its file exists, so it does not count. */
function expectStopForMissingFile(text: string) {
  const told = text.slice(text.indexOf('\n'));
  expect(told).not.toMatch(/\/loopwright-\w+/);
  expect(told).toMatch(/\bstop\b/i);
  expect(told).toMatch(/\bmissing\b/i);
  expect(told).toContain(TASK);
  expect(told).toMatch(/\buser\b.*\brestore\b/i);
}

function expectStopAndAsk(text: string) {
  expectStopForMissingFile(text);
  expect(text).toContain('await-user');
}

/** A task at `stage` whose file is deleted after `before` ran on it. */
function taskWithoutFile(stage: Parameters<typeof contextTask>[0], before = (_repo: string) => {}): string {
  const { repo, file } = contextTask(stage);
  before(repo);
  rmSync(file);
  return repo;
}

describe('the starting context of the main thread with the task file gone', () => {
  it.each(['plan', 'test', 'build', 'review'] as const)(
    'says to stop and ask for the file instead of going on with %s',
    (stage) => {
      expectStopAndAsk(context(taskWithoutFile(stage), 'main'));
    },
  );

  it('says to stop and ask for the file instead of going on with done', () => {
    expectStopAndAsk(
      context(
        taskWithoutFile('review', (repo) => lw(repo, ['stage', 'done'])),
        'main',
      ),
    );
  });

  it('says the same after compaction', () => {
    expectStopAndAsk(restore(taskWithoutFile('build')));
  });

  it('says the same when the implementer report is already saved', () => {
    const repo = taskWithoutFile('build', (r) => lw(r, ['save', 'report'], 'Changes: all done\n'));
    expectStopAndAsk(context(repo, 'main'));
  });

  it('says the same in the fresh session the user switched to', () => {
    const repo = taskWithoutFile('build', (r) => lw(r, ['await-user', 'switching to a fresh session']));
    expectStopAndAsk(context(repo, 'main'));
  });

  it('still shows the question the task waited on', () => {
    const repo = taskWithoutFile('build', (r) => {
      lw(r, ['await-user', 'marker-waiting-reason']);
      ask(r, WHERE_TO_SAVE);
    });
    for (const text of [context(repo, 'main'), restore(repo)]) {
      expectParts(text, ['marker-waiting-reason', ...questionParts(WHERE_TO_SAVE)]);
      expectStopForMissingFile(text);
    }
  });

  it('asks for the `await-user` that makes the stop gate let the turn end', () => {
    const repo = taskWithoutFile('build');
    expect(blockReason(run('stop-gate.mjs', repo, 'stop'))).not.toBeNull();
    expectStopAndAsk(context(repo, 'main'));
    lw(repo, ['await-user', 'the missing task file']);
    expect(blockReason(run('stop-gate.mjs', repo, 'stop'))).toBeNull();
  });
});
