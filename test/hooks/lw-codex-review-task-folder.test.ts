import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { review } from './codex-script.js';
import { validVerdict } from './fake-codex.js';
import { DETAILS } from './task-folder-fixtures.js';

const FILE = `.loopwright/${DETAILS}`;
const ADDED = FILE.replace('decisions', 'added');

/** A review of a task whose folder holds decisions.md. */
const reviewWithFolder = (exec: string) =>
  review(exec, (repo) => {
    mkdirSync(join(repo, dirname(FILE)));
    writeFileSync(join(repo, FILE), '- D1\n  - reason: it is faster\n');
  });

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review change check on the folder of the task', () => {
  it.each([
    ['edits', `fs.appendFileSync('${FILE}', 'edited by codex\\n');`, DETAILS],
    ['deletes', `fs.rmSync('${FILE}');`, DETAILS],
    ['adds', `fs.writeFileSync('${ADDED}', 'new\\n');`, ADDED],
  ])('prints an error naming the file and no verdict when codex %s one', (_name, exec, path) => {
    const result = reviewWithFolder(exec);
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toContain(path);
  });

  it('prints the verdict when codex leaves the folder as it was', () => {
    expect(reviewWithFolder('')).toEqual({ verdict: validVerdict });
  });
});
