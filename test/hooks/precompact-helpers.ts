import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isolatedEnv, makeRepo, runLw } from './helpers.js';

const HOOK = resolve(__dirname, '../../content/hooks/precompact-instructions.mjs');
const TASK = 'tasks/t.md';

export function activeTask(stage: string): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright', TASK), '# T\n\nstatus: active\nstage: plan\n\n## Goal\n\nShip it.\n');
  runLw(repo, ['start', TASK]);
  runLw(repo, ['stage', 'test']);
  if (stage !== 'test') runLw(repo, ['stage', stage]);
  return repo;
}

export function precompact(cwd: string, input?: string, env?: Record<string, string>) {
  const r = spawnSync('node', [HOOK, '--tool', 'claude'], {
    cwd,
    input: input ?? JSON.stringify({ hook_event_name: 'PreCompact', trigger: 'auto', cwd }),
    encoding: 'utf8',
    env: isolatedEnv(env),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}
