import { describe, expect, it } from 'vitest';
import { write } from './lw-write-helpers.js';
import { logOf } from './origin-label-fixtures.js';
import { failedReview, inBuild, largeSession, nowOf } from './progress-trail-fixtures.js';

type Session = ReturnType<typeof largeSession>;

const REASON = 'the criterion was wrong';

/** Slice 1 back in Build after its first review failed. */
function reviewedOnce(): Session {
  const s = largeSession({ 'fix-round cap': '3' });
  inBuild(s);
  failedReview(s, 1);
  s.lw('stage', 'build');
  return s;
}

/** The log lines `change` added; every earlier line must be left as it was. */
function addedBy(s: Session, change: () => void): string[] {
  const before = logOf(s.file);
  change();
  const after = logOf(s.file);
  expect(after.slice(0, before.length)).toEqual(before);
  return after.slice(before.length);
}

const scopeChange = (s: Session, text: string) => write(s.repo, ['add', 'scope-change'], `${text}\n`);

function rebuilt(s: Session) {
  s.lw('mark', 'S1', 'todo');
  inBuild(s);
}

describe('reopen writes one line in the review log', () => {
  it.each([
    ['to Test', ['test'], /\btest\b/i],
    ['to Plan', ['plan'], /\bplan\b/i],
    ['for several slices', ['plan', '--slice', 'S1,S2'], /\bplan\b/i],
  ])('%s, with the review it followed and the reason but no date', (_name, args, target) => {
    const s = reviewedOnce();
    const added = addedBy(s, () => s.lw('reopen', ...args, REASON));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/^- (?!Scope change:)/);
    expect(added[0]!.replace(REASON, '')).toMatch(target);
    expect(added[0]).toContain('S1 R1');
    expect(added[0]).toContain(REASON);
    expect(added[0]).not.toMatch(/\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2}/);
  });

  it('without naming a round when nothing was reviewed yet', () => {
    const s = largeSession();
    inBuild(s);
    const added = addedBy(s, () => s.lw('reopen', 'test', REASON));
    expect(added).toHaveLength(1);
    expect(added[0]).toContain(REASON);
    expect(added[0]).not.toMatch(/\bR\d/);
  });

  it('for every go-back, naming the latest round each time', () => {
    const s = reviewedOnce();
    s.lw('reopen', 'test', 'first reason');
    rebuilt(s);
    failedReview(s, 2);
    const added = addedBy(s, () => s.lw('reopen', 'test', 'second reason'));
    expect(added).toHaveLength(1);
    expect(added[0]).toContain('S1 R2');
    expect(added[0]).toContain('second reason');
  });

  it('for a reason that holds a line break', () => {
    const s = reviewedOnce();
    const added = addedBy(s, () => s.lw('reopen', 'test', 'first part\n## second part'));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/first part.*second part/);
  });
});

describe('reopen after a scope change', () => {
  it('completes the scope-change line instead of adding a second one', () => {
    const s = reviewedOnce();
    const added = addedBy(s, () => {
      scopeChange(s, 'siblings included');
      s.lw('reopen', 'plan', 'include siblings in the fix');
    });
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/^- Scope change: siblings included/);
    expect(added[0]).toMatch(/\bplan\b/i);
    expect(added[0]).toContain('S1 R1');
    expect(added[0]).toContain('include siblings in the fix');
  });

  it('leaves a completed line alone and adds its own for a later go-back', () => {
    const s = reviewedOnce();
    scopeChange(s, 'siblings included');
    s.lw('reopen', 'plan', 'include siblings in the fix');
    rebuilt(s);
    const added = addedBy(s, () => s.lw('reopen', 'test', REASON));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/^- (?!Scope change:)/);
    expect(added[0]).toContain(REASON);
  });

  it('leaves a scope-change line from before the last review alone', () => {
    const s = reviewedOnce();
    scopeChange(s, 'siblings included');
    failedReview(s, 2);
    const added = addedBy(s, () => s.lw('reopen', 'test', REASON));
    expect(added).toHaveLength(1);
    expect(added[0]).toContain('S1 R2');
    expect(added[0]).toContain(REASON);
  });
});

describe('fix-round budget after a go-back', () => {
  /** The Now line of the fix round after `goBack` and one more failed review; the go-back must be logged. */
  function budgetAfter(goBack: (s: Session) => void): string {
    const s = reviewedOnce();
    expect(addedBy(s, () => goBack(s)).join('\n')).toContain(REASON);
    rebuilt(s);
    failedReview(s, 2);
    return nowOf(s.lw('stage', 'build'));
  }

  it.each(['test', 'plan'])('goes on after a return to %s without a scope change', (target) => {
    expect(budgetAfter((s) => s.lw('reopen', target, REASON))).toContain('fix round 2 of 3');
  });

  it('starts fresh after a scope change', () => {
    const goBack = (s: Session) => {
      scopeChange(s, 'siblings included');
      s.lw('reopen', 'plan', REASON);
    };
    expect(budgetAfter(goBack)).toContain('fix round 1 of 3');
  });
});
