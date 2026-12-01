import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, isolatedEnv, makeRepo, runLw } from './helpers.js';

const HOOK = resolve(__dirname, '../../content/hooks/plain-questions.mjs');
const TASK = 'tasks/t.md';

const TASK_FILE = `# Plain words

kind: feature
status: active
stage: plan

## Goal

Mentions AC9 and D9 in prose only.

## Acceptance criteria

- AC1 first criterion
`;

function activeRepo(): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright', TASK), TASK_FILE);
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  return repo;
}

function ask(repo: string, question: string) {
  const input = JSON.stringify({
    cwd: repo,
    tool_name: 'AskUserQuestion',
    tool_input: { questions: [{ question, header: 'Check', multiSelect: false, options: [] }] },
  });
  const r = spawnSync('node', [HOOK, '--tool', 'claude'], { cwd: repo, input, encoding: 'utf8', env: isolatedEnv() });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('question check: edges', () => {
  it('allows an id the task file only mentions in prose', () => {
    expect(blockReason(ask(activeRepo(), 'Is AC9 still what you want, or D9?'))).toBeNull();
  });

  it('allows an id that only extends a defined one', () => {
    expect(blockReason(ask(activeRepo(), 'Is AC10 still what you want?'))).toBeNull();
  });

  it('counts two denials again after a third attempt went through', () => {
    const repo = activeRepo();
    const bad = 'Is AC1 still what you want?';
    expect([bad, bad, bad, bad, bad, bad].map((q) => blockReason(ask(repo, q)) !== null)).toEqual([
      true,
      true,
      false,
      true,
      true,
      false,
    ]);
  });

  it('allows with a warning when the task file is gone', () => {
    const repo = activeRepo();
    rmSync(join(repo, '.loopwright', TASK));
    const r = ask(repo, 'Is AC1 still what you want?');
    expect(r.code).toBe(0);
    expect(r.stderr).toMatch(/hook error/);
  });
});
