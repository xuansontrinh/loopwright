import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect } from 'vitest';
import { blockReason, isolatedEnv, loadFixture, makeRepo, runLw } from './helpers.js';

const HOOKS = resolve(__dirname, '../../content/hooks');
const FIX = resolve(__dirname, '../fixtures/hooks');

export function run(
  script: string,
  repo: string,
  kind: string,
  agentType?: string,
  tool = 'claude',
  env?: Record<string, string>,
) {
  const p = loadFixture(join(FIX, `${tool}-${kind}.json`), repo);
  // Claude Code 2.1 puts the --agent name of a `claude -p --agent <name>` session in agent_type (copied from a real Stop payload).
  if (agentType) p.agent_type = agentType;
  const r = spawnSync('node', [join(HOOKS, script), '--tool', tool], {
    cwd: repo,
    input: JSON.stringify(p),
    encoding: 'utf8',
    env: isolatedEnv(env),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** A repo with the `locked` test and its task at `stage`. */
export function buildTask(stage = 'build', locked = 'test/t.test.ts'): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright/tasks/t.md'), '# T\n\n## Goal\n\nShip it.\n');
  runLw(repo, ['start', 'tasks/t.md']);
  runLw(repo, ['stage', 'test']);
  mkdirSync(dirname(join(repo, locked)), { recursive: true });
  writeFileSync(join(repo, locked), 'x');
  expect(runLw(repo, ['lock', locked]).code).toBe(0);
  runLw(repo, ['stage', 'build']);
  if (stage !== 'build') runLw(repo, ['stage', stage]);
  return repo;
}

export const status = (repo: string) => JSON.parse(runLw(repo, ['status', '--history']).stdout);

/** Blocks one stop first, so a role session that resets or adds to the stop count shows. */
export function expectRoleStopsPass(repo: string, stop: (role?: string) => ReturnType<typeof run>) {
  expect(blockReason(stop())).not.toBeNull();
  const before = status(repo);
  expect(before.stopBlocks).toBe(1);
  for (const role of ['scout', 'tester', 'implementer', 'reviewer']) {
    expect(stop(role), role).toEqual({ code: 0, stdout: '', stderr: '' });
  }
  const after = status(repo);
  expect(after.stopBlocks).toBe(1);
  expect(after.history).toEqual(before.history);
}
