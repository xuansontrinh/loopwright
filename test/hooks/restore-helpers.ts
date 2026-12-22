import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect } from 'vitest';
import { isolatedEnv } from './helpers.js';

const HOOK = resolve(__dirname, '../../content/hooks/reinject-context.mjs');

/** The text the context restore hook gives back after compaction. */
export function restore(repo: string, tool: 'claude' | 'codex' = 'claude'): string {
  const r = spawnSync('node', [HOOK, '--tool', tool], {
    cwd: repo,
    input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'compact', cwd: repo }),
    encoding: 'utf8',
    env: isolatedEnv(),
  });
  expect(r.status, r.stderr).toBe(0);
  return tool === 'codex' ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : r.stdout;
}
