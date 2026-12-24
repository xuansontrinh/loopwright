import { describe, expect, it } from 'vitest';
import { lines, readSkill } from '../helpers.js';
import { sectionOf } from '../skill-text.js';
import { recordAnswer } from './chosen-go-back-fixtures.js';
import { nextStep } from './context-fixtures.js';
import { ONE_PICKED, answerMinor, finalReview } from './minor-fixes-fixtures.js';

function expectNoSecondResume(text: string | undefined) {
  expect(text, 'the step that goes on with the go-back').toBeDefined();
  expect(text).toMatch(/\b(no|not|without|never|nor)\b(?:[^.;]|\.(?=mjs)){0,80}\bresume\b/i);
  expect(text).toMatch(/reopen|go(-| )back/i);
}

describe('the next step of a go-back the user chose says not to run `resume` again', () => {
  it('for a scope change in Review', () => {
    const s = finalReview(false, 'pass');
    recordAnswer(s, 'siblings of the fixed bug', 'scope-change', 'siblings included');
    expectNoSecondResume(nextStep(s.repo));
  });

  it('for an undecided finding', () => {
    const s = finalReview(false, 'fail');
    recordAnswer(s, 'an undecided finding', 'finding', 'src/a.ts:3: back to Test — the test checks the wrong name');
    expectNoSecondResume(nextStep(s.repo));
  });

  it('for picked minor findings', () => {
    const s = finalReview(false, 'pass');
    answerMinor(s, ONE_PICKED);
    expectNoSecondResume(nextStep(s.repo));
  });

  it('in Done', () => {
    const s = finalReview(false, 'pass');
    s.lw('stage', 'done');
    recordAnswer(s, 'go back from done', 'scope-change', 'the empty name must be refused instead');
    expectNoSecondResume(nextStep(s.repo));
  });
});

describe('the Setup step that goes on with a chosen go-back says not to run `resume` again', () => {
  it.each([
    ['picked minor findings in Review', 'review', [/picked minor findings/]],
    ['a scope change in Review', 'review', [/reopen plan/, /scope[- ]change/i]],
    ['an undecided finding in Review', 'review', [/undecided/i, /go(-| )back/i]],
    ['a go-back in Done', 'done', [/"Going back"/]],
  ])('for %s', (_name, skill, needles) => {
    expectNoSecondResume(lines(sectionOf(readSkill(skill), 'Setup'), ...needles)[0]);
  });
});
