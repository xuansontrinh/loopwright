import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { approve, buildingRepo, editBlock, REASON } from './approved-edit-fixtures.js';
import { runLw } from './helpers.js';
import { refusesWith } from './refusal-helpers.js';

const locks = (repo: string) => {
  const r = runLw(repo, ['check-locks']);
  return { code: r.code, ...JSON.parse(r.stdout) };
};
const edit = (repo: string, text: string) => writeFileSync(join(repo, 'a.txt'), text);
const ACCEPTED = {
  code: 0,
  ok: true,
  changed: [],
  missing: [],
  lockedAfterBuild: [],
  relockedAfterReopen: [],
  accepted: [{ path: 'a.txt', reason: REASON }],
};

/** A task in `stage` whose a.txt has an open approval. */
function approvedRepo(stage = 'build'): string {
  const repo = buildingRepo();
  if (stage !== 'build') runLw(repo, ['stage', stage]);
  approve(repo);
  return repo;
}

describe.each(['build', 'review'])('re-locking an approved edit in %s', (stage) => {
  it('works and leaves check-locks passing, with the path and reason under accepted', () => {
    const repo = approvedRepo(stage);
    edit(repo, 'new wording\n');
    const r = runLw(repo, ['lock', 'a.txt']);
    expect(r.code, r.stderr).toBe(0);
    expect(locks(repo)).toMatchObject(ACCEPTED);
  });

  it('works as an unlock when the test was deleted', () => {
    const repo = approvedRepo(stage);
    rmSync(join(repo, 'a.txt'));
    const r = runLw(repo, ['unlock', 'a.txt']);
    expect(r.code, r.stderr).toBe(0);
    expect(locks(repo)).toMatchObject(ACCEPTED);
  });
});

describe('the approval after the re-lock', () => {
  it('has ended, so the guard blocks the file and it cannot be locked again', () => {
    const repo = approvedRepo();
    edit(repo, 'new wording\n');
    expect(runLw(repo, ['lock', 'a.txt']).code).toBe(0);
    expect(editBlock(repo)).toContain('a.txt is a locked acceptance test');
    edit(repo, 'changed again\n');
    refusesWith(repo, ['lock', 'a.txt'], /loopwright: /);
    expect(locks(repo)).toMatchObject({ code: 1, ok: false, changed: ['a.txt'] });
  });

  it('has ended after an unlock too, so the file cannot be locked again', () => {
    const repo = approvedRepo();
    expect(runLw(repo, ['unlock', 'a.txt']).code).toBe(0);
    refusesWith(repo, ['lock', 'a.txt'], /loopwright: /);
  });

  it('does not accept a later re-lock of the same file', () => {
    const repo = approvedRepo();
    edit(repo, 'new wording\n');
    expect(runLw(repo, ['lock', 'a.txt']).code).toBe(0);
    runLw(repo, ['stage', 'test']);
    edit(repo, 'changed again\n');
    runLw(repo, ['lock', 'a.txt']);
    runLw(repo, ['stage', 'build']);
    expect(locks(repo)).toMatchObject({ lockedAfterBuild: ['a.txt'], accepted: [] });
  });
});

describe('an approval covers its own path only', () => {
  it.each([
    ['lock', ['b.txt']],
    ['lock', ['a.txt', 'b.txt']],
    ['lock', ['c.txt']],
    ['unlock', ['b.txt']],
    ['unlock', ['a.txt', 'b.txt']],
  ])('%s of %j is refused and changes nothing', (command, paths) => {
    const repo = approvedRepo();
    writeFileSync(join(repo, 'c.txt'), 'c\n');
    refusesWith(repo, [command, ...paths], /loopwright: /);
  });
});
