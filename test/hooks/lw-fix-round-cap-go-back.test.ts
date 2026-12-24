import { describe, expect, it } from 'vitest';
import { lines, readSkill } from '../helpers.js';
import { sectionOf } from '../skill-text.js';
import { nextStep } from './context-fixtures.js';
import { write } from './lw-write-helpers.js';
import { reviewRound } from './minor-fixes-fixtures.js';
import { nowOf, trailSession } from './progress-trail-fixtures.js';
import { restore } from './restore-helpers.js';

const review = readSkill('review');
const REASON = 'the findings question how names are parsed';

function atCap() {
  const s = trailSession({ 'fix-round cap': '1' });
  s.lw('stage', 'build');
  reviewRound(s, 'fail', 1);
  s.lw('stage', 'build');
  reviewRound(s, 'fail', 2);
  return s;
}

describe('going back to Plan at the fix-round cap', () => {
  it('is recorded while the task still waits, then starts the fix rounds again', () => {
    const s = atCap();
    s.lw('await-user', 'the fix-round cap is reached');
    write(s.repo, ['add', 'scope-change'], `${REASON}\n`);
    expect(nextStep(s.repo)).toMatch(/^Waiting on the user: the fix-round cap is reached/);

    s.lw('resume');
    s.lw('reopen', 'plan', REASON);
    expect(nextStep(s.repo)).toMatch(/^Continue \/loopwright-plan\b/);

    s.lw('stage', 'build');
    reviewRound(s, 'fail', 3);
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 1 of 1');
  });

  it('adds the scope-change line before `resume` and `reopen` in the skill', () => {
    const [step] = lines(sectionOf(review, 'Outcome'), /^ +- Go back to Plan → /);
    expect(step).toMatch(/scope-change line first, then run `resume` and `reopen plan` as one call/);
  });
});

describe('a session that starts while the task waits at the fix-round cap', () => {
  it.each([
    ['the answer', /await-user "([^"]*fix-round cap[^"]*)"/],
    ['the hand fix', /await-user "([^"]*hand fix[^"]*)"/],
  ])('is sent to the Review skill for what ends the wait for %s, also after compaction', (_name, command) => {
    const reason = command.exec(review)![1]!;
    const { repo, lw } = atCap();
    lw('await-user', reason);
    for (const line of [nextStep(repo), restore(repo).split('\n')[2]]) {
      expect(line).toContain(`Waiting on the user: ${reason} — do not proceed until they answer; `);
      expect(line).toMatch(/Setup of the Review skill, which says what ends this wait/);
      expect(line).not.toMatch(/then run lw\.mjs resume/);
    }
  });

  it('goes on with the answer, without a plain `resume`', () => {
    const [step] = lines(sectionOf(review, 'Setup'), /It waits at the fix-round cap/);
    expect(step).toMatch(/run no `resume` before that/);
    expect(step).toMatch(/hand fix[^.]*without `resume`/);
  });

  it('is what the general rule on `resume` after an answer leaves room for', () => {
    const [gates] = lines(review, /^Human gates/);
    expect(gates).toMatch(/resume`, except at the fix-round cap/);
  });
});

describe('a session that starts while the task waits on deviations in Build', () => {
  it('asks only about those no decision settles', () => {
    const [step] = lines(sectionOf(readSkill('build'), 'Setup'), /It waits for the user on the deviations/);
    expect(step).toMatch(/step 4 of Steps: ask only about those no recorded decision settles/);
  });
});
