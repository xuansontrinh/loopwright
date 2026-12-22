import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { indexFiles } from './commit-branch-helpers.js';
import { git, makeRepo } from './helpers.js';

// Windows does not allow a file name that ends in a space.
it.skipIf(process.platform === 'win32')('staged file names keep a space at their start or end', () => {
  const repo = makeRepo();
  for (const name of [' a.txt', 'b.txt ']) writeFileSync(join(repo, name), 'x\n');
  git(repo, ['add', '-A']);
  expect(indexFiles(repo)).toEqual([' a.txt', 'b.txt ']);
});
