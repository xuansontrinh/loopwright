import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isolatedEnv, makeRepo, runLw } from './helpers.js';

const HOOK = resolve(__dirname, '../../content/hooks/plain-questions.mjs');
const TASK = 'tasks/t.md';

const TASK_FILE = `# Plain words

kind: feature
status: active
stage: plan

## Goal

Ship it.

## Acceptance criteria

- AC1 first criterion
`;

interface Question {
  question: string;
  header: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
}

const plain: Question = {
  question: 'Which way should the new check report a problem?',
  header: 'Report',
  multiSelect: false,
  options: [
    { label: 'Stop with a message', description: 'The check ends the run and prints what went wrong.' },
    { label: 'Warn and go on', description: 'The check prints a warning and the run continues.' },
  ],
};

function activeRepo(): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright', TASK), TASK_FILE);
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  return repo;
}

function ask(repo: string, q: Question) {
  const input = JSON.stringify({
    session_id: 'sess-1',
    cwd: repo,
    hook_event_name: 'PreToolUse',
    tool_name: 'AskUserQuestion',
    tool_input: { questions: [q] },
    tool_use_id: 'toolu_1',
  });
  const r = spawnSync('node', [HOOK, '--tool', 'claude'], { cwd: repo, input, encoding: 'utf8', env: isolatedEnv() });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function expectThrough(r: { code: number | null; stdout: string; stderr: string }): void {
  expect(r.code).toBe(0);
  expect(r.stdout).toBe('');
  expect(r.stderr).toBe('');
}

describe('question check: glossary terms', () => {
  it.each([
    'acceptance criterion',
    'acceptance criteria',
    'fix round',
    'fix rounds',
    'stop gate',
    're-lock',
    'two-pass',
  ])('a question using "%s" outside brackets reaches the user', (term) => {
    const q = { ...plain, question: `Do you want to change the ${term} for this task?` };
    expectThrough(ask(activeRepo(), q));
  });

  it('a glossary term inside double quotes reaches the user', () => {
    const q = { ...plain, question: 'Should the "fix round" cap stay at 3, or the "acceptance criteria" be cut?' };
    expectThrough(ask(activeRepo(), q));
  });

  it.each([
    ['header', { ...plain, header: 'Fix round cap' }],
    [
      'option label',
      { ...plain, options: [{ label: 'Keep the stop gate', description: 'Nothing changes.' }, plain.options[1]!] },
    ],
    [
      'option description',
      {
        ...plain,
        options: [
          plain.options[0]!,
          { label: 'Warn and go on', description: 'Skips the re-lock and the two-pass review.' },
        ],
      },
    ],
  ])('a glossary term in the %s reaches the user', (_field, q) => {
    expectThrough(ask(activeRepo(), q));
  });

  it('a bare task id in the same question as a glossary term is still sent back, naming only the id', () => {
    const r = ask(activeRepo(), { ...plain, question: 'Does AC1 cover the fix round cap?' });
    const out = JSON.parse(r.stdout);
    expect(out.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(out.hookSpecificOutput.permissionDecisionReason).toContain('AC1');
  });
});
