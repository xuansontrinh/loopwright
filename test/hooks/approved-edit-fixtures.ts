import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { blockReason, makeRepo, runGuard, runLw } from './helpers.js';

export const REASON = 'the user wants the new error wording';

/** A task in Build with a.txt and b.txt locked. */
export function buildingRepo(): string {
  const repo = makeRepo();
  writeFileSync(join(repo, 'b.txt'), 'b\n');
  runLw(repo, ['start', 'tasks/2026-11-08-x.md']);
  runLw(repo, ['stage', 'test']);
  expect(runLw(repo, ['lock', 'a.txt', 'b.txt']).code).toBe(0);
  runLw(repo, ['stage', 'build']);
  return repo;
}

/** The question to the user and its answer, as the skills record them. */
export function ask(repo: string): void {
  runLw(repo, ['await-user', 'edit a locked test']);
  runLw(repo, ['resume']);
}

export function approve(repo: string, path = 'a.txt'): void {
  ask(repo);
  const r = runLw(repo, ['approve-edit', path, '--reason', REASON]);
  expect(r.code, r.stderr).toBe(0);
}

/** Why the guard blocks `tool` from editing these files in one call, or null if it lets the edit through. */
export function editBlock(repo: string, paths: string[] = ['a.txt'], tool = 'claude'): string | null {
  const patch = `*** Begin Patch\n${paths.map((p) => `*** Update File: ${p}\n@@\n-a\n+b\n`).join('')}*** End Patch\n`;
  const input: Record<string, string> =
    tool === 'claude' ? { file_path: join(repo, paths[0]!) } : { [tool === 'codex' ? 'command' : 'patch']: patch };
  return blockReason(runGuard(repo, tool, input));
}
