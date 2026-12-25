import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REASON, buildingRepo, editBlock } from './approved-edit-fixtures.js';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { refusesWith } from './refusal-helpers.js';
import { OPEN_WAIT, OVERRIDE_QUESTION, OVERRIDE_WAIT, interrupt } from './set-aside-fixtures.js';

const APPROVE = ['approve-edit', 'a.txt', '--reason', REASON];

const INTERRUPTIONS: [string, (repo: string) => void][] = [
  [
    'an interruption',
    (repo) => {
      interrupt(repo);
      lw(repo, ['resume']);
    },
  ],
  [
    'an interruption inside another',
    (repo) => {
      interrupt(repo);
      interrupt(repo, OVERRIDE_WAIT, OVERRIDE_QUESTION);
      lw(repo, ['resume']);
      lw(repo, ['resume']);
    },
  ],
];

function waitingInBuild(): string {
  const repo = buildingRepo();
  lw(repo, ['await-user', OPEN_WAIT]);
  return repo;
}

/** Goes back to Test, locks a changed test again and returns how `check-locks` reports it. */
function relockAfterGoBack(repo: string) {
  lw(repo, ['reopen', 'test', REASON]);
  writeFileSync(join(repo, 'a.txt'), 'rewritten\n');
  lw(repo, ['lock', 'a.txt']);
  lw(repo, ['stage', 'build']);
  const { lockedAfterBuild, relockedAfterReopen } = JSON.parse(lw(repo, ['check-locks']));
  return { lockedAfterBuild, relockedAfterReopen };
}

describe.each(INTERRUPTIONS)('the answer to a question that came back after %s', (_name, interruptAndResume) => {
  it('makes a go-back count as chosen by the user', () => {
    const repo = waitingInBuild();
    interruptAndResume(repo);
    lw(repo, ['resume']);
    expect(relockAfterGoBack(repo)).toEqual({
      lockedAfterBuild: [],
      relockedAfterReopen: [{ path: 'a.txt', reason: REASON }],
    });
  });

  it('lets the user approve an edit of a locked test', () => {
    const repo = waitingInBuild();
    interruptAndResume(repo);
    lw(repo, ['resume']);
    const r = runLw(repo, APPROVE);
    expect(r.code, r.stderr).toBe(0);
    expect(editBlock(repo)).toBeNull();
  });
});

describe('an interruption while the question has no answer', () => {
  it('does not make a go-back count as chosen by the user', () => {
    const repo = waitingInBuild();
    interrupt(repo);
    lw(repo, ['resume']);
    expect(relockAfterGoBack(repo)).toEqual({ lockedAfterBuild: ['a.txt'], relockedAfterReopen: [] });
  });

  it('does not approve an edit of a locked test', () => {
    const repo = waitingInBuild();
    interrupt(repo);
    lw(repo, ['resume']);
    refusesWith(repo, APPROVE, /loopwright: approve-edit\b/);
  });
});
