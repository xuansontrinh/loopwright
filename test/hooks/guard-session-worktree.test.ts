import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, git, makeRepo, runGuard, runLw } from './helpers.js';

/** A repo whose task is in build with pkg/t.test.ts and ' y.txt' locked, where pkg is its own git repo. */
function setup(): string {
  const repo = makeRepo();
  const pkg = join(repo, 'pkg');
  mkdirSync(pkg);
  git(pkg, ['init', '-q', '-b', 'main']);
  writeFileSync(join(pkg, 't.test.ts'), 'x');
  writeFileSync(join(repo, ' y.txt'), 'x');
  expect(runLw(repo, ['start', 'tasks/x.md']).code).toBe(0);
  expect(runLw(repo, ['stage', 'test']).code).toBe(0);
  expect(runLw(repo, ['lock', 'pkg/t.test.ts', ' y.txt']).code).toBe(0);
  expect(runLw(repo, ['stage', 'build']).code).toBe(0);
  return repo;
}

describe('guard-locked-tests in the session worktree', () => {
  it('denies a locked test inside a nested git repo of the session worktree', () => {
    const repo = setup();
    for (const target of ['pkg/t.test.ts', join(repo, 'pkg/t.test.ts')]) {
      const r = runGuard(repo, 'claude', { file_path: target });
      expect(blockReason(r)).toContain('locked acceptance test');
    }
  });

  it('denies a patched name with a leading space when its line ends in spaces or CRLF', () => {
    const repo = setup();
    for (const end of ['  ', '\r']) {
      const patch = `*** Begin Patch\n*** Delete File:  y.txt${end}\n*** End Patch\n`;
      expect(blockReason(runGuard(repo, 'codex', { command: patch }))).toContain('locked acceptance test');
    }
  });

  it('allows an unlocked file in the nested git repo', () => {
    const repo = setup();
    expect(blockReason(runGuard(repo, 'claude', { file_path: 'pkg/other.ts' }))).toBeNull();
  });
});
