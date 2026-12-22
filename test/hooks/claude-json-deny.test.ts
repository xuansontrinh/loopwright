import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isolatedEnv, loadFixture, makeRepo, runLw } from './helpers.js';

const HOOKS = resolve(__dirname, '../../content/hooks');
const FIX = resolve(__dirname, '../fixtures/hooks');
const TASK = 'tasks/2026-12-01-x.md';
const RULES_FILE = /prompts[\\/]user-messages\.md/;

function run(script: string, tool: string | null, input: string, cwd: string) {
  const args = tool ? ['--tool', tool] : [];
  const r = spawnSync('node', [join(HOOKS, script), ...args], { cwd, input, encoding: 'utf8', env: isolatedEnv() });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function fixture(name: string, repo: string): string {
  return JSON.stringify(loadFixture(join(FIX, `${name}.json`), repo));
}

function setup(stage: string): string {
  const repo = makeRepo();
  writeFileSync(
    join(repo, '.loopwright', TASK),
    '# Title\n\n## Goal\n\nShip the widget.\n\n## Decisions\n\n- D1: use sqlite\n\n## Acceptance criteria\n\n- AC1 first criterion\n',
  );
  runLw(repo, ['start', TASK]);
  runLw(repo, ['stage', 'test']);
  mkdirSync(join(repo, 'test'));
  writeFileSync(join(repo, 'test/t.test.ts'), 'x');
  expect(runLw(repo, ['lock', 'test/t.test.ts']).code).toBe(0);
  if (stage !== 'test') runLw(repo, ['stage', stage]);
  return repo;
}

function askInput(repo: string, question: string): string {
  return JSON.stringify({
    session_id: 'sess-1',
    cwd: repo,
    hook_event_name: 'PreToolUse',
    tool_name: 'AskUserQuestion',
    tool_input: {
      questions: [
        { question, header: 'Check', multiSelect: false, options: [{ label: 'Yes', description: 'Keep it.' }] },
      ],
    },
    tool_use_id: 'toolu_1',
  });
}

describe('question check blocks on Claude Code with a JSON deny', () => {
  const question = 'Is AC1 still what you want?';

  it('denies a bare task id through stdout, with no stderr and exit 0', () => {
    const repo = setup('plan');
    const r = run('plain-questions.mjs', 'claude', askInput(repo, question), repo);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.hookSpecificOutput.hookEventName).toBe('PreToolUse');
    expect(out.hookSpecificOutput.permissionDecision).toBe('deny');
    const reason: string = out.hookSpecificOutput.permissionDecisionReason;
    expect(reason).toContain(question);
    expect(reason).toContain('AC1');
    expect(reason).toMatch(RULES_FILE);
  });

  it('lets the third question through after two denials in a row', () => {
    const repo = setup('plan');
    const input = askInput(repo, question);
    const results = [1, 2, 3].map(() => run('plain-questions.mjs', 'claude', input, repo));
    expect(results.map((r) => r.code)).toEqual([0, 0, 0]);
    expect(results.map((r) => JSON.parse(r.stdout || '{}').hookSpecificOutput?.permissionDecision)).toEqual([
      'deny',
      'deny',
      undefined,
    ]);
    expect(results[2]!.stdout).toBe('');
  });
});

describe('locked-test guard on Claude Code', () => {
  it('denies an edit of a locked test through stdout, naming the file, with exit 0', () => {
    const repo = setup('build');
    const r = run('guard-locked-tests.mjs', 'claude', fixture('claude-pretooluse', repo), repo);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.hookSpecificOutput.hookEventName).toBe('PreToolUse');
    expect(out.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(out.hookSpecificOutput.permissionDecisionReason).toContain('test/t.test.ts');
  });
});

describe('stop gate on Claude Code', () => {
  it.each(['build', 'review'])('blocks a stop in %s through stdout with exit 0', (stage) => {
    const repo = setup(stage);
    const r = run('stop-gate.mjs', 'claude', fixture('claude-stop', repo), repo);
    expect(r.code).toBe(0);
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.decision).toBe('block');
    expect(typeof out.reason).toBe('string');
    expect(out.reason.length).toBeGreaterThan(0);
  });

  it('records each block and lets the stop through after 3 blocks', () => {
    const repo = setup('build');
    const input = fixture('claude-stop', repo);
    for (let i = 1; i <= 3; i++) {
      expect(JSON.parse(run('stop-gate.mjs', 'claude', input, repo).stdout).decision).toBe('block');
      const s = JSON.parse(runLw(repo, ['status', '--history']).stdout);
      expect(s.history.at(-1)).toMatchObject({ event: 'stop-blocked', detail: String(i) });
    }
    const r = run('stop-gate.mjs', 'claude', input, repo);
    expect(r.code).toBe(0);
    expect(r.stdout).toBe('');
  });
});

describe('Codex, Junie and no tool flag keep blocking through stderr and exit 2', () => {
  const guardPayload = { codex: 'codex-pretooluse', junie: 'junie-pretooluse', none: 'claude-pretooluse' };
  const stopPayload = { codex: 'codex-stop', junie: 'junie-stop', none: 'claude-stop' };

  it.each(['codex', 'junie', 'none'] as const)('guard with --tool %s', (tool) => {
    const repo = setup('build');
    const r = run('guard-locked-tests.mjs', tool === 'none' ? null : tool, fixture(guardPayload[tool], repo), repo);
    expect(r.code).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('test/t.test.ts');
  });

  it.each(['codex', 'junie', 'none'] as const)('stop gate with --tool %s', (tool) => {
    const repo = setup('build');
    const r = run('stop-gate.mjs', tool === 'none' ? null : tool, fixture(stopPayload[tool], repo), repo);
    expect(r.code).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('no passing review');
  });
});
