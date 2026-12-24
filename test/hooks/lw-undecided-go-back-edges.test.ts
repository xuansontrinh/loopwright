import { describe, expect, it } from 'vitest';
import { recordAnswer } from './chosen-go-back-fixtures.js';
import { nextStep } from './context-fixtures.js';
import { finalReview } from './minor-fixes-fixtures.js';

const failedReviewAnswered = (...answers: string[]) => {
  const s = finalReview(false, 'fail');
  for (const answer of answers) recordAnswer(s, 'an undecided finding', 'finding', answer);
  return nextStep(s.repo);
};

describe('the next step after answers to undecided findings', () => {
  it.each([
    ['Test first', ['Test', 'Plan']],
    ['Plan first', ['Plan', 'Test']],
  ])('goes back to Plan when both targets were chosen, %s', (_name, targets) => {
    const next = failedReviewAnswered(...targets.map((t, i) => `src/a.ts:${i + 1}: back to ${t} — the rule is wrong`));
    expect(next).toContain('go-back to Plan');
  });

  it.each(['fix', 'dismissed'])('is Build when the reason of a "%s" answer quotes a go-back answer', (answer) => {
    expect(failedReviewAnswered(`src/a.ts:3: ${answer} — not worth it: back to Plan — said the reviewer`)).toMatch(
      /^Continue \/loopwright-build\b/,
    );
  });
});
