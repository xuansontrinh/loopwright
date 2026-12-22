import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hookSpecs } from '../../src/install/hook-wiring.js';
import { LW, makeBareRepo, makeRepo, runLw } from './helpers.js';
import { activeTask, precompact } from './precompact-helpers.js';

const RULES = resolve(__dirname, '../../content/prompts/user-messages.md');

const instructions = (taskLine: string, wait?: string) =>
  [
    taskLine,
    ...(wait ? [`Waiting on the user: ${wait}`] : []),
    'Keep in the summary, word for word where it is a quote:',
    '- the task file path and the stage;',
    '- any question the user has not answered yet, with its options;',
    '- unresolved review findings, verbatim;',
    '- blocked checks not yet run on the host, with their commands;',
    "- the last review round's findings sent to Build, its approach advice and reason, and its undecided findings not yet asked, word for word until the next verdict;",
    '- the implementer report, if a second review pass is still due;',
    '- any user decision that is not yet written in the task file;',
    `- that every message to the user follows ${RULES}, which is read again after compaction.`,
    `After compaction, the starting context is restored; if it is missing or cut, run node "${LW}" context main instead of reading the whole task file.`,
  ].join('\n');

describe('compaction instructions hook', () => {
  it('prints the exact instructions for an active task', () => {
    const repo = activeTask('build');
    const r = precompact(repo);
    expect(r.code).toBe(0);
    expect(r.stdout.trimEnd()).toBe(instructions('loopwright task in progress: tasks/t.md (stage: build).'));
  });

  it('names the stage the task is in', () => {
    const repo = activeTask('review');
    expect(precompact(repo).stdout).toContain('loopwright task in progress: tasks/t.md (stage: review).');
  });

  it('adds the pending wait after the first line', () => {
    const repo = activeTask('build');
    runLw(repo, ['await-user', 'deviations in build']);
    const r = precompact(repo);
    expect(r.code).toBe(0);
    expect(r.stdout.trimEnd()).toBe(
      instructions('loopwright task in progress: tasks/t.md (stage: build).', 'deviations in build'),
    );
    expect(r.stdout.split('\n')[1]).toBe('Waiting on the user: deviations in build');
  });

  it('says a background Codex review is not a user wait and names resume', () => {
    const repo = activeTask('review');
    runLw(repo, ['await-user', 'codex review running']);
    const out = precompact(repo).stdout;
    expect(out).not.toContain('Waiting on the user');
    expect(out).toContain('no user answer is pending');
    expect(out).toContain('completion notice');
    expect(out).toContain('lw.mjs resume');
  });

  it('drops the wait line once the user has answered', () => {
    const repo = activeTask('build');
    runLw(repo, ['await-user', 'deviations in build']);
    runLw(repo, ['resume']);
    expect(precompact(repo).stdout).not.toContain('Waiting on the user');
  });

  it('prints nothing and exits 0 with no .loopwright folder', () => {
    const r = precompact(makeBareRepo());
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
  });

  it('prints nothing and exits 0 with no active task', () => {
    const r = precompact(makeRepo());
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
  });

  it('prints nothing and exits 0 once the task is done', () => {
    const repo = activeTask('build');
    runLw(repo, ['done']);
    const r = precompact(repo);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
  });

  it('prints nothing and exits 0 with stdin that is not JSON', () => {
    const repo = activeTask('build');
    const r = precompact(repo, 'this is not json');
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
  });

  it('prints nothing and exits 0 with LOOPWRIGHT_HOOKS=off', () => {
    const repo = activeTask('build');
    const r = precompact(repo, undefined, { LOOPWRIGHT_HOOKS: 'off' });
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('');
  });
});

describe('compaction instructions hook wiring', () => {
  it('wires PreCompact for Claude without a matcher', () => {
    // https://code.claude.com/docs/en/hooks.md (PreCompact): no matcher means manual and automatic compaction both run it
    expect(hookSpecs('claude')).toContainEqual({ event: 'PreCompact', script: 'precompact-instructions.mjs' });
  });

  it('does not wire PreCompact for codex or junie', () => {
    expect(hookSpecs('codex').some((s) => s.event === 'PreCompact')).toBe(false);
    expect(hookSpecs('junie').some((s) => s.event === 'PreCompact')).toBe(false);
  });
});
