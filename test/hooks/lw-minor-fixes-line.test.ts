import { describe, expect, it } from 'vitest';
import { ONE_PICKED, answerMinor, reviewRound } from './minor-fixes-fixtures.js';
import { HARD_BREAK, largeSession, nowOf, sliceLine, trailSession } from './progress-trail-fixtures.js';
import { passSlice } from './reopen-slice-fixtures.js';

const trailOf = (progress: string[]) =>
  progress.filter((l) => l && !l.includes('Now:')).map((l) => l.replace(HARD_BREAK, ''));

const UP_TO_THE_SLICES = [
  'Plan ✅',
  '🧩 **slice 1:** Test ✅ → Build ✅ → Review ✅',
  '🧩 **slice 2:** Test ✅ → Build ✅ → Review ✅',
];

function passedSlices() {
  const s = largeSession();
  passSlice(s, 1);
  passSlice(s, 2);
  return s;
}

function pickedOnLargeTask(wholeBranch: 'at once' | 'after a fix round' = 'at once') {
  const s = passedSlices();
  if (wholeBranch === 'at once') reviewRound(s, 'pass', 1, 'whole');
  else {
    reviewRound(s, 'fail', 1, 'whole');
    s.lw('stage', 'build');
    reviewRound(s, 'pass', 2, 'whole');
  }
  answerMinor(s, ONE_PICKED);
  return s;
}

describe('progress list of a large task while picked minor findings are fixed', () => {
  it('puts the fixes and their reviews on a new last line, and the whole branch line ends at its pass', () => {
    const s = pickedOnLargeTask('after a fix round');
    const expectSteps = (progress: string[], minorFixes: string) =>
      expect(trailOf(progress)).toEqual([
        ...UP_TO_THE_SLICES,
        '🧩 **whole branch:** Review ❌ → Build ✅ → Review ✅',
        `🧩 **minor fixes:** ${minorFixes}`,
      ]);

    expectSteps(s.lw('stage', 'build'), 'Build ▶️');
    expectSteps(s.lw('stage', 'review'), 'Build ✅ → Review ▶️');
    expectSteps(reviewRound(s, 'fail', 3, 'whole'), 'Build ✅ → Review ❌');
    expectSteps(s.lw('stage', 'build'), 'Build ✅ → Review ❌ → Build ▶️');
    expectSteps(reviewRound(s, 'pass', 4, 'whole'), 'Build ✅ → Review ❌ → Build ✅ → Review ✅');
    expectSteps(s.lw('stage', 'done'), 'Build ✅ → Review ❌ → Build ✅ → Review ✅ → Done ▶️');
  });

  it('keeps a return to Test, and a second one from the Build that follows, on the minor fixes line', () => {
    const s = pickedOnLargeTask();
    const expectSteps = (progress: string[], minorFixes: string) =>
      expect(trailOf(progress)).toEqual([
        ...UP_TO_THE_SLICES,
        '🧩 **whole branch:** Review ✅',
        `🧩 **minor fixes:** ${minorFixes}`,
      ]);

    expectSteps(s.lw('reopen', 'test', 'the picked finding sits in a locked test'), '↩️ Test ▶️');
    expectSteps(s.lw('stage', 'test'), '↩️ Test ▶️');
    expectSteps(s.lw('stage', 'build'), '↩️ Test ✅ → Build ▶️');
    expectSteps(
      s.lw('reopen', 'test', 'a deviation needs a changed locked test'),
      '↩️ Test ✅ → Build ✅ → ↩️ Test ▶️',
    );
    s.lw('stage', 'test');
    expectSteps(s.lw('stage', 'build'), '↩️ Test ✅ → Build ✅ → ↩️ Test ✅ → Build ▶️');
    expectSteps(reviewRound(s, 'pass', 2, 'whole'), '↩️ Test ✅ → Build ✅ → ↩️ Test ✅ → Build ✅ → Review ✅');
  });
});

describe.each([
  ['small', 'fixed in Build', ['build'], ['stage', 'build'], 'Plan ✅ → Build ✅ → Review ✅', 'Build ▶️'],
  [
    'standard',
    'fixed in Build',
    ['test', 'build'],
    ['stage', 'build'],
    'Plan ✅ → Test ✅ → Build ✅ → Review ✅',
    'Build ▶️',
  ],
  [
    'standard',
    'inside a locked test',
    ['test', 'build'],
    ['reopen', 'test', 'the picked finding sits in a locked test'],
    'Plan ✅ → Test ✅ → Build ✅ → Review ✅',
    '↩️ Test ▶️',
  ],
])('progress list of a %s task with a picked minor finding %s', (tier, _where, stages, next, mainLine, firstStep) => {
  it('ends the main line at its passed review and adds the later steps on a minor fixes line', () => {
    const s = trailSession({ tier });
    for (const stage of stages) s.lw('stage', stage);
    reviewRound(s, 'pass', 1);
    answerMinor(s, ONE_PICKED);

    const started = s.lw(...next);
    expect(trailOf(started)).toEqual([mainLine, `🧩 **minor fixes:** ${firstStep}`]);
    expect(nowOf(started)).toMatch(/^\*\*Now: (?:Build|Test), minor fixes\*\*/);

    if (next[0] === 'reopen') s.lw('stage', 'build');
    const reviewing = s.lw('stage', 'review');
    expect(nowOf(reviewing)).toMatch(/^\*\*Now: Review, minor fixes\*\*/);
    const passed = reviewRound(s, 'pass', 2);
    expect(trailOf(passed)).toHaveLength(2);
    expect(trailOf(passed)[0]).toBe(mainLine);
    expect(sliceLine(passed, 'minor fixes')).toMatch(/Build ✅ → Review ✅$/);
  });
});

describe('Now line while the picked minor findings of a large task are fixed', () => {
  it('names minor fixes in Test, Build and Review and says the whole branch passed with no fix rounds', () => {
    const s = pickedOnLargeTask();
    const expectNow = (progress: string[], stage: string) => {
      expect(nowOf(progress)).toContain(`**Now: ${stage}, minor fixes**`);
      expect(nowOf(progress)).toContain('whole branch passed with no fix rounds');
    };

    expectNow(s.lw('reopen', 'test', 'the picked finding sits in a locked test'), 'Test');
    expectNow(s.lw('stage', 'build'), 'Build');
    expectNow(s.lw('stage', 'review'), 'Review');
  });

  it('counts only the failed reviews before the whole branch passed', () => {
    const s = pickedOnLargeTask('after a fix round');
    s.lw('stage', 'build');
    reviewRound(s, 'fail', 3, 'whole');
    const now = nowOf(s.lw('stage', 'build'));
    expect(now).toContain('**Now: Build, minor fixes** · fix round 2 of 3');
    expect(now).toContain('whole branch passed after 1 fix round ▶️');
  });
});

describe('going back from Done after the review of the minor fixes passed', () => {
  it.each([
    ['large', 'whole branch', '**Now: Test, whole branch**'],
    ['standard', undefined, '**Now: Test**'],
  ] as const)('on a %s task shows on the line it showed on before', (tier, label, now) => {
    const large = tier === 'large';
    const s = large ? passedSlices() : trailSession({ tier });
    const scope = large ? 'whole' : undefined;
    if (!large) for (const stage of ['test', 'build']) s.lw('stage', stage);
    reviewRound(s, 'pass', 1, scope);
    answerMinor(s, ONE_PICKED);
    s.lw('stage', 'build');
    reviewRound(s, 'pass', 2, scope);
    s.lw('stage', 'done');

    const back = s.lw('reopen', 'test', 'one more case is wanted');
    expect(nowOf(back)).toContain(now);
    s.lw('stage', 'test');
    const built = s.lw('stage', 'build');
    const line = label ? sliceLine(built, label) : trailOf(built).find((l) => l.startsWith('Plan '))!;
    expect(line).toMatch(/→ ↩️ Test ✅ → Build ▶️$/);
    expect(trailOf(built).filter((l) => l.includes('minor fixes') && l.includes('↩️'))).toEqual([]);
  });
});
