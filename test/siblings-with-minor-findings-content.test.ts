import { describe, expect, it } from 'vitest';
import { expectSavedBeforeResume } from './answer-order.js';
import { lines, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const review = readSkill('review');
const outcome = sectionOf(review, 'Outcome');

describe('siblings and minor findings after the final passing review', () => {
  const joint = () => {
    const found = itemsOf(outcome).find(
      (i) => /\bsiblings?\b/i.test(i) && /\bminor findings\b/i.test(i) && /\btwo questions\b/i.test(i),
    );
    expect(found, 'the step that asks about both lists').toBeDefined();
    return found!;
  };

  it('are asked about in one prompt with two questions', () => {
    expect(joint()).toMatch(/\b(one|same|single) prompt\b/i);
  });

  it('get only the matching question when one of the lists is empty', () => {
    const oneQuestion = /\bonly\b[^.;]{0,60}\bquestion\b|\bquestion\b[^.;]{0,30}\bonly\b/i;
    expect(lines(joint(), oneQuestion, /\b(empty|one of|one list|no siblings|none)\b/i)).not.toEqual([]);
  });

  it('never wait for another final pass because the siblings are included', () => {
    expect(lines(outcome, /\bnext final pass\b|\bthey wait for\b/i)).toEqual([]);
  });
});

describe('siblings included together with picked minor findings', () => {
  // The state tool takes a scope change for a go-back still to run only while it is the last entry of the review log.
  const goBack = () => {
    const [found] = lines(outcome, /add minor-answer.*add scope-change/);
    expect(found, 'the step that saves both answers').toBeDefined();
    return found!;
  };

  it('has both answers saved in one call before the wait ends, and then one go-back to Plan', () => {
    expectSavedBeforeResume(goBack(), /add minor-answer.*add scope-change/, 'reopen plan');
    expect(goBack().split(/\bresume\b/)[0]).toMatch(/\bone call\b|\btogether\b/i);
  });

  it('names the siblings and the picked findings in the reason of that go-back', () => {
    expect(goBack()).toMatch(
      /(reopen plan ['"]|\breason\b)[^`.]*(\bsiblings?\b[^`.]*\b(picked|minor)\b|\b(picked|minor)\b[^`.]*\bsiblings?\b)/i,
    );
  });

  it('gives each picked finding a work item in a reopened slice of a large task, also when no slice covers its file', () => {
    const steps = lines(
      readSkill('plan'),
      /\bpicked\b/i,
      /\bminor findings?\b/i,
      /\bwork items?\b/i,
      /\breopened slices?\b|\bslices?\b[^.;]{0,40}\b(reopened|redo(es|ne)?)\b/i,
      /\b(also|even) (when|if) no slice\b/i,
    );
    expect(steps).not.toEqual([]);
  });

  it('is reviewed as usual, not as a check of minor fixes alone', () => {
    const [step] = lines(review, '**Picked minor findings.**');
    expect(step).toMatch(/\bsiblings\b|\bscope[- ]change\b/i);
  });
});

describe('siblings left out next to answered minor findings', () => {
  it('has both answers saved in one call before the wait ends', () => {
    const [step] = lines(outcome, /siblings not included|not include the siblings/i, 'add minor-answer');
    expect(step, 'the step for siblings that are not included').toBeDefined();
    expect(step!.split(/\bresume\b/)[0]).toMatch(/\bone call\b.*add minor-answer.*&&.*(add followup|save answer)/);
    expect(lines(outcome, /\btwo questions\b/i, /\bboth answers while the task still waits\b/i)).not.toEqual([]);
  });
});
