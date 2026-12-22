import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';

const TASK = 'tasks/2026-11-08-x.md';

const status = (repo: string) => JSON.parse(runLw(repo, ['status']).stdout);

function run(repo: string, ...commands: string[][]): void {
  for (const args of commands) {
    const r = runLw(repo, args);
    expect(r.code, r.stderr).toBe(0);
  }
}

/** A task in Build with a.txt and b.txt locked. */
function built(): string {
  const repo = makeRepo();
  writeFileSync(join(repo, 'b.txt'), 'b\n');
  run(repo, ['start', TASK], ['stage', 'test'], ['lock', 'a.txt', 'b.txt'], ['stage', 'build']);
  return repo;
}

describe('status shows a go-back to Plan without the history', () => {
  it('shows the go-back and its reason only once the task was sent back', () => {
    const repo = built();
    expect(status(repo).reopened ?? null).toBeNull();
    run(repo, ['reopen', 'plan', 'the scope grew']);
    const state = status(repo);
    expect(state.reopened).toEqual({ target: 'plan', reason: 'the scope grew' });
    expect(state).not.toHaveProperty('history');
  });

  it('keeps showing it through later events other than a Build', () => {
    const repo = built();
    run(
      repo,
      ['reopen', 'plan', 'the scope grew'],
      ['await-user', 'a question'],
      ['resume'],
      ['stage', 'plan'],
      ['stage', 'test'],
      ['lock', 'a.txt'],
    );
    expect(status(repo).reopened).toEqual({ target: 'plan', reason: 'the scope grew' });
  });

  it('stops showing it at the next Build, and a second go-back shows its own reason', () => {
    const repo = built();
    run(repo, ['reopen', 'plan', 'the scope grew']);
    expect(status(repo).reopened).toEqual({ target: 'plan', reason: 'the scope grew' });
    run(repo, ['stage', 'build']);
    expect(status(repo).reopened ?? null).toBeNull();
    run(repo, ['reopen', 'plan', 'the approach is wrong']);
    expect(status(repo).reopened).toEqual({ target: 'plan', reason: 'the approach is wrong' });
  });
});

describe('check-locks shows the last lock event of each flagged test', () => {
  const checkLocks = (repo: string) => JSON.parse(runLw(repo, ['check-locks']).stdout);

  it('tells an unlocked test from a re-locked one', () => {
    const repo = built();
    run(repo, ['stage', 'test'], ['unlock', 'a.txt']);
    writeFileSync(join(repo, 'b.txt'), 'rewritten\n');
    run(repo, ['lock', 'b.txt']);
    const out = checkLocks(repo);
    expect(out.lockedAfterBuild.sort()).toEqual(['a.txt', 'b.txt']);
    expect(out.lastLockEvent).toMatchObject({ 'a.txt': 'unlock', 'b.txt': 'lock' });
  });

  it.each([
    ['unlocked and then locked again', ['unlock', 'lock'], 'lock'],
    ['re-locked and then unlocked', ['lock', 'unlock'], 'unlock'],
  ])('reports the latest event of a test %s', (_name, commands, latest) => {
    const repo = built();
    run(repo, ['stage', 'test'], ...commands.map((command) => [command, 'a.txt']));
    const out = checkLocks(repo);
    expect(out.lockedAfterBuild).toEqual(['a.txt']);
    expect(out.lastLockEvent).toMatchObject({ 'a.txt': latest });
  });
});
