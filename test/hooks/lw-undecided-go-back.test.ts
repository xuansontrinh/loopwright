import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { recordAnswer } from './chosen-go-back-fixtures.js';
import { nextStep } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { write } from './lw-write-helpers.js';
import { reviewRound } from './minor-fixes-fixtures.js';
import { failedReview, inBuild, largeSession, nowOf, trailSession } from './progress-trail-fixtures.js';
import { passSlice } from './reopen-slice-fixtures.js';

const BUILD = 'Continue /loopwright-build; locked tests must not be edited.';
const REASON = 'the empty name must be refused instead';

type Session = ReturnType<typeof trailSession>;

function withLockedTest(s: Session) {
  s.lw('stage', 'test');
  s.lw('lock', 'a.txt');
  return s;
}

const SCOPES = [
  {
    scope: 'a task without slices',
    inFailedReview: () => {
      const s = withLockedTest(trailSession());
      s.lw('stage', 'build');
      reviewRound(s, 'fail', 1);
      return s;
    },
    build: (s: Session) => s.lw('stage', 'build'),
    failAgain: (s: Session) => reviewRound(s, 'fail', 2),
  },
  {
    scope: 'a slice',
    inFailedReview: () => {
      const s = withLockedTest(largeSession());
      inBuild(s);
      failedReview(s, 1);
      return s;
    },
    build: (s: Session) => {
      s.lw('mark', 'S1', 'tested');
      s.lw('stage', 'build');
    },
    failAgain: (s: Session) => failedReview(s, 2),
  },
  {
    scope: 'the whole branch',
    inFailedReview: () => {
      const s = withLockedTest(largeSession());
      passSlice(s, 1);
      passSlice(s, 2);
      reviewRound(s, 'fail', 1, 'whole');
      return s;
    },
    build: (s: Session) => s.lw('stage', 'build'),
    failAgain: (s: Session) => reviewRound(s, 'fail', 2, 'whole'),
  },
];

const goBack = (s: Session, target: string) =>
  recordAnswer(s, 'an undecided finding', 'finding', `src/a.ts:3: back to ${target} — ${REASON}`);

function expectGoBackNext(repo: string, target: string) {
  const next = nextStep(repo);
  const other = target === 'Plan' ? 'Test' : 'Plan';
  expect(next).toMatch(/\/loopwright-review\b/);
  expect(next).toMatch(new RegExp(`go(-| )back to ${target}|reopen ${target}`, 'i'));
  expect(next).not.toMatch(new RegExp(`back to ${other}|reopen ${other}`, 'i'));
  expect(next).not.toMatch(/loopwright-(build|done)/);
}

describe.each(SCOPES)('a go-back answering an undecided finding on $scope', ({ inFailedReview, build, failAgain }) => {
  describe.each(['Plan', 'Test'])('to %s', (target) => {
    it('is the next step until it has run, then that stage is', () => {
      const s = inFailedReview();
      goBack(s, target);
      expectGoBackNext(s.repo, target);

      s.lw('reopen', target.toLowerCase(), REASON);
      expect(nextStep(s.repo)).toMatch(new RegExp(`^Continue /loopwright-${target.toLowerCase()}\\b`));
    });

    it("keeps the user's choice and the fix-round count, and is not named again after the next failed review", () => {
      const s = inFailedReview();
      goBack(s, target);
      expectGoBackNext(s.repo, target);
      s.lw('reopen', target.toLowerCase(), REASON);

      s.lw('stage', 'test');
      writeFileSync(join(s.repo, 'a.txt'), 'rewritten\n');
      s.lw('lock', 'a.txt');
      build(s);
      const locks = JSON.parse(lw(s.repo, ['check-locks']));
      expect(locks.relockedAfterReopen).toEqual([{ path: 'a.txt', reason: REASON }]);
      expect(locks.lockedAfterBuild).toEqual([]);

      failAgain(s);
      expect(nextStep(s.repo)).toBe(BUILD);
      expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 2 of 3');
    });
  });
});

describe('answers to several undecided findings', () => {
  it('name the go-back next to a fix, and no go-back for a fix whose reason mentions one', () => {
    const s = SCOPES[0]!.inFailedReview();
    write(s.repo, ['add', 'finding'], 'src/b.ts:7: fix — going back to Plan is not needed for it\n');
    expect(nextStep(s.repo)).toBe(BUILD);
    goBack(s, 'Test');
    expectGoBackNext(s.repo, 'Test');
  });
});
