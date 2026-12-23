import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { recordGitCalls } from './git-trace.js';
import { git, makeBareRepo, makeRepo } from './helpers.js';

const commits = (repo: string) => git(repo, ['rev-list', '--count', 'HEAD']);
const hooks = (repo: string) => readdirSync(join(repo, '.git', 'hooks'));

describe.each([
  ['makeRepo', makeRepo],
  ['makeBareRepo', makeBareRepo],
])('%s', (_name, make) => {
  it('starts no git program', () => {
    // The one git call made here shows that the recording works.
    const calls = recordGitCalls(() => git(make(), ['branch', '--show-current']));
    expect(calls).toEqual([expect.stringMatching(/branch --show-current$/)]);
  });

  it('returns a clean repository on main with a.txt committed and an empty hooks folder', () => {
    const repo = make();
    expect(git(repo, ['rev-parse', '--show-toplevel'])).toBe(repo.replaceAll('\\', '/'));
    expect(git(repo, ['branch', '--show-current'])).toBe('main');
    expect(git(repo, ['status', '--porcelain'])).toBe('');
    expect(commits(repo)).toBe('1');
    expect(git(repo, ['ls-tree', '-r', '--name-only', 'HEAD'])).toBe('a.txt');
    expect(git(repo, ['show', 'HEAD:a.txt'])).toBe('one');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('one\n');
    expect(hooks(repo)).toEqual([]);
  });

  it('keeps a commit, file and hook out of repositories made before and after', () => {
    const before = make();
    const changed = make();
    writeFileSync(join(changed, 'b.txt'), 'two\n');
    git(changed, ['add', 'b.txt']);
    git(changed, ['commit', '-q', '-m', 'second']);
    writeFileSync(join(changed, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n');
    const after = make();

    expect(commits(changed)).toBe('2');
    for (const other of [before, after]) {
      expect(commits(other)).toBe('1');
      expect(existsSync(join(other, 'b.txt'))).toBe(false);
      expect(hooks(other)).toEqual([]);
    }
  });
});
