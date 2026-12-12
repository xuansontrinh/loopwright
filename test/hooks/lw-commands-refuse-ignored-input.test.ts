import { existsSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';
import { MESSAGE, changeFiles, indexFiles, taskRepoOn } from './commit-branch-helpers.js';
import { runLwWithOpenStdin } from './open-stdin.js';

const TASK = 'tasks/2026-12-01-x.md';
const EXTRA = 'zzextra';
const taskRepo = () => taskRepoOn('work');

const snapshot = (repo: string) => ({
  state: runLw(repo, ['status']).stdout,
  head: git(repo, ['rev-parse', 'HEAD']),
  branches: git(repo, ['branch', '--list']),
  worktrees: git(repo, ['worktree', 'list']),
});

/** A started task in a linked worktree, where `adopt` and `carry` run. */
function linkedTaskRepo(): string {
  const main = taskRepo();
  const linked = join(main, '..', `${basename(main)}-linked`);
  writeFileSync(join(main, '.loopwright/tasks/old.md'), '# Old task\n\n## Goal\n\nx\n');
  git(main, ['worktree', 'add', '-q', '-b', 'other', linked]);
  expect(runLw(linked, ['start', TASK], 'Add the widget').code).toBe(0);
  return linked;
}

function refusesWith(repo: string, args: string[], message: RegExp, input?: string): void {
  const before = snapshot(repo);
  const r = runLw(repo, args, input);
  expect(r.code, `${args.join(' ')}: ${r.stdout}`).toBe(1);
  expect(r.stderr).toMatch(message);
  expect(snapshot(repo)).toEqual(before);
}

describe('commands with known flags refuse an extra word', () => {
  it.each([
    [['stage', 'build', EXTRA], undefined],
    [['branch', 'feature-x', EXTRA], undefined],
    [['verdict', 'pass', '--round', '1', EXTRA], undefined],
    [['brief', 'reviewer', EXTRA], undefined],
    [['effort', 'scout', EXTRA], undefined],
    [['adopt', 'tasks/old.md', EXTRA], undefined],
    [['keep-base', '--reason', 'r', EXTRA], undefined],
    [['codex-review', EXTRA], 'review this\n'],
  ] as [string[], string | undefined][])('%j names the word and changes nothing', (args, input) => {
    refusesWith(args[0] === 'adopt' ? linkedTaskRepo() : taskRepo(), args, new RegExp(EXTRA), input);
  });
});

describe('commands that take no argument refuse one', () => {
  it.each(['dir', 'resume', 'status', 'done', 'config', 'fingerprint', 'check-locks', 'tasks', 'carry'])(
    '%s names the word and changes nothing',
    (command) => {
      refusesWith(command === 'carry' ? linkedTaskRepo() : taskRepo(), [command, EXTRA], new RegExp(EXTRA));
    },
  );
});

describe('commit refuses input it would ignore', () => {
  it('an extra word is named and nothing is committed', () => {
    const repo = taskRepo();
    changeFiles(repo);
    expect(runLw(repo, ['commit', '--prepare']).code).toBe(0);
    refusesWith(repo, ['commit', EXTRA], new RegExp(EXTRA), MESSAGE);
  });

  it('--prepare finishes without reading an open stdin and adds the files to the index', async () => {
    const repo = taskRepo();
    changeFiles(repo);
    const r = await runLwWithOpenStdin(repo, ['commit', '--prepare']);
    expect(r.finished, 'commit --prepare waited for stdin to close').toBe(true);
    expect(r.code, r.stderr).toBe(0);
    expect(indexFiles(repo).length).toBeGreaterThan(0);
  });
});

describe('accept-locks refuses an unknown flag', () => {
  it('names the flag and records nothing', () => {
    refusesWith(taskRepo(), ['accept-locks', '--reason', 'r', '--bogus'], /--bogus/);
  });
});

describe('commands that make a stub do not read stdin', () => {
  it('park finishes with an open stdin and writes the stub', async () => {
    const repo = taskRepo();
    const r = await runLwWithOpenStdin(repo, ['park', 't']);
    expect(r.finished, 'park waited for stdin to close').toBe(true);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(join(repo, '.loopwright', JSON.parse(r.stdout).stub as string))).toBe(true);
  });

  it('worktree --stub finishes with an open stdin and creates the worktree', async () => {
    const repo = makeRepo();
    const stub = JSON.parse(runLw(repo, ['park', 'Later work']).stdout).stub as string;
    const r = await runLwWithOpenStdin(repo, ['worktree', 't', '--stub', stub]);
    expect(r.finished, 'worktree --stub waited for stdin to close').toBe(true);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(JSON.parse(r.stdout).worktree as string)).toBe(true);
  });
});
