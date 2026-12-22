import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';

const TASK = 'tasks/t.md';

function pulledLocks(files: string[]): string[] | undefined {
  const repo = makeRepo();
  const commit = (content: string) => {
    for (const file of files) writeFileSync(join(repo, file), content);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'edit']);
  };
  const lw = (...args: string[]) => {
    const r = runLw(repo, args);
    expect(r.code, r.stderr).toBe(0);
    return r.stdout;
  };
  commit('original\n');
  lw('start', TASK);
  lw('stage', 'test');
  lw('lock', ...files);
  lw('stage', 'build');
  commit('pulled\n');
  lw('start', TASK, '--force', '--base', 'HEAD');
  lw('stage', 'build');
  return JSON.parse(lw('brief', 'implementer')).pulledLocks?.sort();
}

// Windows does not allow these file names.
describe.skipIf(process.platform === 'win32')('brief pulledLocks with whitespace at the start of a path', () => {
  it.each([
    ['a line break', '\nx.txt'],
    ['a space', ' x.txt'],
    ['a tab', '\tx.txt'],
  ])('lists a pulled locked file whose path starts with %s', (_, file) => {
    expect(pulledLocks([file])).toEqual([file]);
  });

  it.each(['\nx.txt', ' x.txt', '\tx.txt'])('lists %j next to another pulled locked file', (file) => {
    expect(pulledLocks([file, 'b.txt'])).toEqual([file, 'b.txt']);
  });
});
