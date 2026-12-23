import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';
import { cloneOfNewOrigin } from './origin-helpers.js';

const TASK = 'tasks/2026-11-08-x.md';

const brief = (repo: string) => JSON.parse(runLw(repo, ['brief', 'implementer']).stdout);
const head = (repo: string) => git(repo, ['rev-parse', 'HEAD']);

function write(repo: string, file: string, content: string): void {
  writeFileSync(join(repo, file), content);
  git(repo, ['add', file]);
}

/**
 * A repo on the working branch `work`, which tracks a bare origin and holds two tests, with a started task.
 * `upstream` pushes someone else's commit from a clone and returns its id.
 */
function trackingTask() {
  const repo = makeRepo();
  git(repo, ['config', 'user.name', 'Test']);
  git(repo, ['config', 'user.email', 't@example.com']);
  git(repo, ['switch', '-q', '-c', 'work']);
  write(repo, 'a.test.ts', 'locked\n');
  write(repo, 'b.test.ts', 'locked\n');
  git(repo, ['commit', '-q', '-m', 'add tests']);
  const other = cloneOfNewOrigin(repo, 'work');
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  const upstream = (file: string, content = `${file}\n`): string => {
    git(other, ['pull', '-q', '--ff-only']);
    write(other, file, content);
    git(other, ['commit', '-q', '-m', `edit ${file}`]);
    git(other, ['push', '-q']);
    return head(other);
  };
  return { repo, upstream };
}

/** Commits `file` through the state tool and pushes it to the upstream branch. */
function ownPushed(repo: string, file: string, content = `${file}\n`): string {
  write(repo, file, content);
  const r = runLw(repo, ['commit'], `edit ${file}`);
  expect(r.code, r.stderr).toBe(0);
  git(repo, ['push', '-q']);
  return head(repo);
}

const pull = (repo: string) => git(repo, ['pull', '-q', '--ff-only']);

describe('brief headMoved after the task commits are pushed', () => {
  it('is absent when only commits made by the state tool are on the upstream branch', () => {
    const { repo } = trackingTask();
    ownPushed(repo, 'one.txt');
    ownPushed(repo, 'two.txt');
    expect(brief(repo)).not.toHaveProperty('headMoved');
  });

  it('stays absent after the task is restarted on the same base', () => {
    const { repo } = trackingTask();
    const base = head(repo);
    ownPushed(repo, 'one.txt');
    expect(runLw(repo, ['start', TASK, '--force', '--base', base]).code).toBe(0);
    expect(brief(repo)).not.toHaveProperty('headMoved');
  });

  it('reports a commit pulled on top of the own commit and names the own one as local work', () => {
    const { repo, upstream } = trackingTask();
    const own = ownPushed(repo, 'own.txt');
    const theirs = upstream('theirs.txt');
    pull(repo);
    const moved = brief(repo).headMoved;
    expect(moved.localOnly).toEqual([own.slice(0, 7)]);
    expect(moved.commits).toContainEqual(expect.stringContaining(theirs));
  });

  it('reports a commit pulled before the own commit and names the own one as local work', () => {
    const { repo, upstream } = trackingTask();
    const theirs = upstream('theirs.txt');
    pull(repo);
    const own = ownPushed(repo, 'own.txt');
    const moved = brief(repo).headMoved;
    expect(moved.localOnly).toEqual([own.slice(0, 7)]);
    expect(moved.commits).toContainEqual(expect.stringContaining(theirs));
  });
});

describe('pulledLocks after the task commits are pushed', () => {
  it.each([
    ['keep-base --pulled', ['keep-base', '--reason', 'pull approved', '--pulled']],
    ['a base move', ['start', TASK, '--force', '--base', 'HEAD']],
  ])('%s lists the locked test a pulled commit changed, not the one only an own commit changed', (_name, args) => {
    const { repo, upstream } = trackingTask();
    runLw(repo, ['stage', 'test']);
    runLw(repo, ['lock', 'a.test.ts', 'b.test.ts']);
    runLw(repo, ['stage', 'build']);
    ownPushed(repo, 'a.test.ts', 'weakened\n');
    upstream('b.test.ts', 'pulled\n');
    pull(repo);
    expect(runLw(repo, args).code).toBe(0);
    expect(brief(repo).pulledLocks).toEqual(['b.test.ts']);
    expect(JSON.parse(runLw(repo, ['check-locks']).stdout).changed.sort()).toEqual(['a.test.ts', 'b.test.ts']);
  });
});
