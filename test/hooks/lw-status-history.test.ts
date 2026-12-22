import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';

const TASK = 'tasks/2026-11-08-x.md';

function printed(repo: string, ...args: string[]) {
  const r = runLw(repo, args);
  expect(r.code, r.stderr).toBe(0);
  return JSON.parse(r.stdout);
}

function started(): string {
  const repo = makeRepo();
  printed(repo, 'start', TASK);
  return repo;
}

describe('lw.mjs leaves the event history out of the state it prints', () => {
  it('start prints the new state without the history', () => {
    const state = printed(makeRepo(), 'start', TASK);
    expect(state).toMatchObject({ task: TASK, stage: 'plan' });
    expect(state).not.toHaveProperty('history');
  });

  it('a forced restart prints the state without the history it keeps', () => {
    const repo = started();
    printed(repo, 'stage', 'test');
    const state = printed(repo, 'start', TASK, '--force');
    expect(state).toMatchObject({ task: TASK, stage: 'plan' });
    expect(state).not.toHaveProperty('history');
  });

  it.each([
    ['status', ['status'], { task: TASK, stage: 'plan' }],
    ['await-user', ['await-user', 'a question'], { task: TASK, awaitingUser: 'a question' }],
    ['resume', ['resume'], { task: TASK, stage: 'plan' }],
    ['done', ['done'], { task: TASK, stage: 'done' }],
  ])('%s prints the state without the history', (_name, args, fields) => {
    const state = printed(started(), ...args);
    expect(state).toMatchObject(fields);
    expect(state).not.toHaveProperty('history');
  });

  it('status --history prints the same state with every event in order', () => {
    const repo = started();
    printed(repo, 'stage', 'test');
    printed(repo, 'lock', 'a.txt');
    printed(repo, 'stage', 'build');
    printed(repo, 'reopen', 'test', 'a test misses a case');
    printed(repo, 'await-user', 'a question');
    printed(repo, 'resume');
    const { history, ...state } = printed(repo, 'status', '--history');
    expect(state).toEqual(printed(repo, 'status'));
    expect(history.map((e: { event: string; detail: string }) => `${e.event}:${e.detail}`)).toEqual([
      `start:${TASK}`,
      'stage:test',
      'lock:a.txt',
      'stage:build',
      'reopen:test',
      'await-user:a question',
      'resume:a question',
    ]);
    expect(history[4]).toMatchObject({ reason: 'a test misses a case', at: expect.any(String) });
  });
});
