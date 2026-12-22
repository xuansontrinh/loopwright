import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { blockReason, makeRepo, runGuard, runLw } from './helpers.js';

// The key of tool_input that carries the patch in each tool's payload.
const PATCH_KEY = { codex: 'command', junie: 'patch' } as const;
const INDENTS = [
  ['spaces', '  '],
  ['a tab', '\t'],
] as const;
const FILE_LINES: [string, (indent: string, path: string) => string[]][] = [
  ['Add File', (indent, path) => [`${indent}*** Add File: ${path}`, '+b']],
  ['Update File', (indent, path) => [`${indent}*** Update File: ${path}`, '@@', '-a', '+b']],
  ['Delete File', (indent, path) => [`${indent}*** Delete File: ${path}`]],
  ['Move to', (indent, path) => ['*** Update File: from.txt', `${indent}*** Move to: ${path}`, '@@', '-a', '+b']],
];

let repo: string;

beforeAll(() => {
  repo = makeRepo();
  writeFileSync(join(repo, 'x.txt'), 'a\n');
  writeFileSync(join(repo, ' y.txt'), 'a\n');
  for (const args of [
    ['start', 'tasks/t.md'],
    ['stage', 'test'],
    ['lock', 'x.txt', ' y.txt'],
    ['stage', 'build'],
  ]) {
    const r = runLw(repo, args);
    expect(r.code, r.stderr).toBe(0);
  }
});

describe.each(['codex', 'junie'] as const)('guard-locked-tests apply_patch paths (%s)', (tool) => {
  const guard = (lines: string[]) =>
    runGuard(repo, tool, { [PATCH_KEY[tool]]: ['*** Begin Patch', ...lines, '*** End Patch', ''].join('\n') });

  const denial = (path: string) => `loopwright: ${path} is a locked acceptance test.`;

  describe.each(FILE_LINES)('%s line', (_, lines) => {
    it.each(INDENTS)('indented with %s is denied for a locked test', (_, indent) => {
      expect(blockReason(guard(lines(indent, 'x.txt'))) ?? 'allowed').toContain(denial('x.txt'));
    });

    it.each(INDENTS)('indented with %s is allowed for a file that is not locked', (_, indent) => {
      const r = guard(lines(indent, 'other.txt'));
      expect(r.code, r.stderr).toBe(0);
      expect(blockReason(r)).toBeNull();
    });

    it('naming a locked test that starts with a space is denied', () => {
      expect(blockReason(guard(lines('', ' y.txt'))) ?? 'allowed').toContain(denial(' y.txt'));
    });

    it('with spaces after the path is denied for a locked test', () => {
      expect(blockReason(guard(lines('', 'x.txt  '))) ?? 'allowed').toContain(denial('x.txt'));
    });
  });
});
