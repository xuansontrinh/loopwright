import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, isolatedEnv, loadFixture, makeRepo, runLw } from './helpers.js';

const HOOKS = resolve(__dirname, '../../content/hooks');
const FIX = resolve(__dirname, '../fixtures/hooks');

function run(script: string, repo: string, kind: string, agentType?: string, tool = 'claude') {
  const p = loadFixture(join(FIX, `${tool}-${kind}.json`), repo);
  // Claude Code 2.1 puts the --agent name of a `claude -p --agent <name>` session in agent_type (copied from a real Stop payload).
  if (agentType) p.agent_type = agentType;
  const r = spawnSync('node', [join(HOOKS, script), '--tool', tool], {
    cwd: repo,
    input: JSON.stringify(p),
    encoding: 'utf8',
    env: isolatedEnv(),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function buildTask(stage = 'build'): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright/tasks/t.md'), '# T\n\n## Goal\n\nShip it.\n');
  runLw(repo, ['start', 'tasks/t.md']);
  runLw(repo, ['stage', 'test']);
  mkdirSync(join(repo, 'test'));
  writeFileSync(join(repo, 'test/t.test.ts'), 'x');
  expect(runLw(repo, ['lock', 'test/t.test.ts']).code).toBe(0);
  runLw(repo, ['stage', 'build']);
  if (stage !== 'build') runLw(repo, ['stage', stage]);
  return repo;
}

const status = (repo: string) => JSON.parse(runLw(repo, ['status']).stdout);
const stopBlocks = (repo: string) => status(repo).stopBlocks;

describe('stop gate with a headless loopwright role in the same folder', () => {
  it.each(['build', 'review'])(
    'lets a delegated loopwright role stop silently in %s without touching the main session retries',
    (stage) => {
      const repo = buildTask(stage);
      expect(blockReason(run('stop-gate.mjs', repo, 'stop'))).not.toBeNull();
      const before = status(repo);
      expect(before.stopBlocks).toBe(1);
      for (const role of ['implementer', 'implementer', 'tester', 'reviewer', 'scout']) {
        const r = run('stop-gate.mjs', repo, 'stop', `loopwright-${role}`);
        expect(r.code).toBe(0);
        expect(r.stdout).toBe('');
        expect(r.stderr).toBe('');
      }
      const after = status(repo);
      expect(after.stopBlocks).toBe(1);
      expect(after.history).toEqual(before.history);
    },
  );

  it('still blocks the main session, and a session started as some other agent', () => {
    const repo = buildTask();
    run('stop-gate.mjs', repo, 'stop', 'loopwright-implementer');
    expect(blockReason(run('stop-gate.mjs', repo, 'stop'))).toContain('no passing review for the current code');
    expect(blockReason(run('stop-gate.mjs', repo, 'stop', 'my-main-agent'))).not.toBeNull();
    expect(blockReason(run('stop-gate.mjs', repo, 'stop', 'loopwright-coordinator'))).not.toBeNull();
    expect(stopBlocks(repo)).toBe(3);
  });

  it('blocks an agent whose name only starts with a role name', () => {
    const repo = buildTask();
    expect(blockReason(run('stop-gate.mjs', repo, 'stop', 'loopwright-implementer-custom'))).not.toBeNull();
    expect(stopBlocks(repo)).toBe(1);
  });

  it.each(['codex', 'junie'])('keeps the exception to Claude Code, so %s is still gated', (tool) => {
    const repo = buildTask();
    expect(blockReason(run('stop-gate.mjs', repo, 'stop', 'loopwright-implementer', tool))).not.toBeNull();
    expect(stopBlocks(repo)).toBe(1);
  });

  it('still keeps the delegated implementer from editing a locked test', () => {
    const repo = buildTask();
    const r = run('guard-locked-tests.mjs', repo, 'pretooluse', 'loopwright-implementer');
    expect(blockReason(r)).toContain('test/t.test.ts is a locked acceptance test');
  });
});
