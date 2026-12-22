import { describe, expect, it } from 'vitest';
import { context, contextTask, expectParts } from './context-fixtures.js';
import { saveEach } from './lw-save-helpers.js';
import { run } from './stop-gate-helpers.js';

const MAIN = 'loopwright: active task';

function savedTask(): string {
  const { repo } = contextTask('review');
  saveEach(repo);
  return repo;
}

const STARTS: [string, (role: string) => [agent?: string, tool?: string, env?: Record<string, string>]][] = [
  ['--agent on Claude Code', (role) => [`loopwright-${role}`]],
  ['LOOPWRIGHT_ROLE on Codex', (role) => [undefined, 'codex', { LOOPWRIGHT_ROLE: role }]],
];

describe.each(STARTS)('context restore in a session started as a role by %s', (_name, start) => {
  const restored = (repo: string, role: string) => {
    const { code, stdout, stderr } = run('reinject-context.mjs', repo, 'compact', ...start(role));
    expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
    return stdout.startsWith('{') ? (JSON.parse(stdout).hookSpecificOutput.additionalContext as string) : stdout;
  };

  it.each(['tester', 'implementer', 'reviewer'])('gives the %s its own starting context', (role) => {
    const repo = savedTask();
    expectParts(restored(repo, role), [context(repo, role).trimEnd()], [MAIN]);
  });

  it.each(['tester', 'reviewer'])('gives the %s no saved report, findings or note', (role) => {
    expectParts(restored(savedTask(), role), [], ['marker-']);
  });

  it('gives the scout nothing', () => {
    expect(restored(savedTask(), 'scout')).toBe('');
  });
});

describe('context restore and compaction instructions by session', () => {
  it('give a session started as some other agent the main context', () => {
    const repo = savedTask();
    expect(run('reinject-context.mjs', repo, 'compact', 'my-main-agent').stdout).toContain(MAIN);
    expect(run('precompact-instructions.mjs', repo, 'compact', 'my-main-agent').stdout).toContain('context main');
  });

  it.each([
    ['tester', 'context tester instead'],
    ['implementer', 'context implementer instead'],
    ['reviewer', 'context reviewer --pass blind instead'],
  ])('tell the %s to read only its own context after compaction', (role, command) => {
    const { stdout } = run('precompact-instructions.mjs', savedTask(), 'compact', `loopwright-${role}`);
    expectParts(stdout, [command], ['context main']);
  });

  it('name no context to the scout', () => {
    const { stdout } = run('precompact-instructions.mjs', savedTask(), 'compact', 'loopwright-scout');
    expectParts(stdout, ['loopwright task in progress'], ['lw.mjs" context']);
  });
});
