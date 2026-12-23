import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitTopLevel, mainWorktreeRoot } from '../../src/core/git.js';
import { parentWithSubmodule } from './fingerprint-submodule-helpers.js';
import { recordGitCalls } from './git-trace.js';
import { git, makeRepo, runLw, startReviewTask } from './helpers.js';

const topLevelLookups = (run: () => void) => recordGitCalls(run).filter((args) => args === 'rev-parse --show-toplevel');

describe('one command asks git for the repository folder once', () => {
  it('start', () => {
    const repo = makeRepo();
    expect(topLevelLookups(() => startReviewTask(repo))).toHaveLength(1);
  });

  it.each([['status'], ['brief reviewer'], ['verdict pass --round 1'], ['stage build']])('%s', (command) => {
    const repo = makeRepo();
    startReviewTask(repo);
    const lookups = topLevelLookups(() => {
      const r = runLw(repo, command.split(' '));
      expect(r.code, r.stderr).toBe(0);
    });
    expect(lookups).toHaveLength(1);
  });
});

describe('repository folder lookups within one process', () => {
  it('each folder gets its own repository from a single lookup', () => {
    const { parent } = parentWithSubmodule();
    const subfolder = join(parent, 'folder');
    const submodule = join(parent, 'sub');
    const worktree = `${parent}-linked`;
    mkdirSync(subfolder);
    git(parent, ['worktree', 'add', '-q', '-b', 'linked', worktree]);
    const expected = [
      { folder: parent, top: parent, main: parent },
      { folder: subfolder, top: parent, main: parent },
      { folder: submodule, top: submodule, main: submodule },
      { folder: worktree, top: worktree, main: parent },
    ];

    const lookups = topLevelLookups(() => {
      for (let pass = 0; pass < 2; pass++) {
        const found = expected.map(({ folder }) => ({
          folder,
          top: gitTopLevel(folder),
          main: mainWorktreeRoot(folder),
        }));
        expect(found).toEqual(expected);
      }
    });

    expect(lookups).toHaveLength(expected.length);
  });

  it('a folder that becomes a repository after a failed lookup is found', () => {
    const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-late-repo-')));
    const lookups = topLevelLookups(() => {
      expect(() => gitTopLevel(folder)).toThrow(/not a git repository/);
      git(folder, ['init', '-q']);
      expect(gitTopLevel(folder)).toBe(folder);
      expect(gitTopLevel(folder)).toBe(folder);
    });
    expect(lookups).toHaveLength(2);
  });
});
