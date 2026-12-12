import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';
import { EXTRA, TASK, refusesWith, taskRepo } from './refusal-helpers.js';
import { runLwWithOpenStdin } from './open-stdin.js';

function stubRepo(): { repo: string; stub: string } {
  const repo = makeRepo();
  const stub = JSON.parse(runLw(repo, ['park', 'Later work']).stdout).stub as string;
  return { repo, stub };
}

describe('start refuses input it would ignore', () => {
  it('a word after the task path is named', () => {
    const repo = makeRepo();
    writeFileSync(join(repo, '.loopwright', TASK), '# T\n\n## Goal\n\nx\n');
    refusesWith(repo, ['start', TASK, EXTRA], new RegExp(EXTRA));
  });

  it('a mistyped flag in place of the path is named and no task file is written', () => {
    refusesWith(makeRepo(), ['start', '--kinds', 'fix'], /--kinds/, 'Add the widget');
  });

  it('--kind on a proposed stub is named', () => {
    const { repo, stub } = stubRepo();
    refusesWith(repo, ['start', stub, '--kind', 'fix'], /--kind/);
  });

  it('--kind on an active task file is named', () => {
    refusesWith(taskRepo(), ['start', TASK, '--force', '--kind', 'fix'], /--kind/);
  });

  it('--profile on an active task file is named', () => {
    refusesWith(taskRepo(), ['start', TASK, '--force', '--profile', 'deep'], /--profile/);
  });
});

describe('worktree refuses input it would ignore', () => {
  it('--kind next to --stub is named and nothing is created', () => {
    const { repo, stub } = stubRepo();
    refusesWith(repo, ['worktree', 't', '--stub', stub, '--kind', 'fix'], /--kind/, 'Goal.');
  });

  it('a second title word is named and nothing is created', () => {
    refusesWith(makeRepo(), ['worktree', 't', EXTRA], new RegExp(EXTRA), 'Goal.');
  });
});

describe('park refuses input it would ignore', () => {
  it('a mistyped flag after the title is named and no stub or follow-up is written', () => {
    refusesWith(taskRepo(), ['park', 't', '--block'], /--block/);
  });

  it('a one-word title starting with a dash still writes a stub with that title', () => {
    const repo = makeRepo();
    const r = runLw(repo, ['park', '-v flag breaks']);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(join(repo, '.loopwright', JSON.parse(r.stdout).stub as string), 'utf8')).toMatch(
      /^# -v flag breaks$/m,
    );
  });
});

describe('review-diff refuses an unknown flag', () => {
  const reviewedRepo = () => {
    const repo = taskRepo();
    expect(runLw(repo, ['verdict', 'fail', '--round', '1']).code).toBe(0);
    return repo;
  };

  it('--stats is named', () => {
    const repo = reviewedRepo();
    writeFileSync(join(repo, 'a.txt'), 'two\n');
    refusesWith(repo, ['review-diff', '--stats'], /--stats/);
  });

  it('a changed file named -x is still shown', () => {
    const repo = reviewedRepo();
    writeFileSync(join(repo, '-x'), 'dash\n');
    const r = runLw(repo, ['review-diff', '-x']);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('-x');
  });
});

describe('brief refuses --tool it would not use', () => {
  it.each([[['brief', 'tester', '--tool', 'claude']], [['brief', 'reviewer', '--tool', 'codex']]])(
    '%j names --tool',
    (args) => {
      refusesWith(taskRepo(), args, /--tool/);
    },
  );
});

describe('refusals do not wait on stdin', () => {
  it.each([
    [['start', '--kinds', 'fix'], /--kinds/],
    [['start', 'tasks/new.md', EXTRA], new RegExp(EXTRA)],
    [['park', 't', '--block'], /--block/],
    [['worktree', 't', EXTRA], new RegExp(EXTRA)],
    [['worktree', 't', '--stub', 'tasks/none.md', '--kind', 'fix'], /--kind/],
  ] as [string[], RegExp][])('%j exits 1 with an open stdin', async (args, message) => {
    const repo = makeRepo();
    const r = await runLwWithOpenStdin(repo, args);
    expect(r.finished, `${args.join(' ')} waited for stdin to close`).toBe(true);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(existsSync(join(repo, '.loopwright/tasks/new.md'))).toBe(false);
  });
});
