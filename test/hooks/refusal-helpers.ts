import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { git, runLw } from './helpers.js';
import { taskRepoOn } from './commit-branch-helpers.js';

export const TASK = 'tasks/2026-12-01-x.md';
export const EXTRA = 'zzextra';

export const taskRepo = () => taskRepoOn('work');

const tasksIn = (repo: string) =>
  readdirSync(join(repo, '.loopwright/tasks'), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name))
    .sort()
    .map((f) => [f, readFileSync(f, 'utf8')]);

export const snapshot = (repo: string) => ({
  tasks: tasksIn(repo),
  state: runLw(repo, ['status', '--history']).stdout,
  head: git(repo, ['rev-parse', 'HEAD']),
  branches: git(repo, ['branch', '--list']),
  worktrees: git(repo, ['worktree', 'list']),
});

export function refusesWith(repo: string, args: string[], message: RegExp, input?: string): void {
  const before = snapshot(repo);
  const r = runLw(repo, args, input);
  expect(r.code, `${args.join(' ')}: ${r.stdout}`).toBe(1);
  expect(r.stderr).toMatch(message);
  expect(snapshot(repo)).toEqual(before);
}
