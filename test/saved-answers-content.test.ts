import { describe, expect, it } from 'vitest';
import { ASKS_ONLY_THE_REST } from './answer-order.js';
import { lines, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const review = readSkill('review');

describe.each([
  ['doubted blocking findings', /finding you doubt is real/],
  ['undecided findings', /^- Only \*\*Undecided\*\* left/],
])('the Review step that asks about several %s', (_name, needle) => {
  it('saves each answer when it is given', () => {
    const step = itemsOf(sectionOf(review, 'Outcome')).find((i) => needle.test(i))!;
    const saving = step.split(/\.\s/).filter((s) => s.includes('save answer'));
    expect(saving.join('. ')).toMatch(/\b(each|every|before|at once|as soon as)\b/i);
  });
});

describe('a new session in Review with saved answers to review findings', () => {
  const step = () => {
    const [found] = lines(sectionOf(review, 'Setup'), /saved answers?\b/i, /finding/i);
    expect(found, 'a Setup step for saved answers').toBeDefined();
    return found!;
  };

  it('goes on with the saved review result instead of a new review', () => {
    expect(step()).toMatch(/\b(no|not|never|without|nor|skip|instead of)\b[^.;]{0,60}\breview\b/i);
  });

  it('asks only about the findings without an answer', () => {
    expect(step()).toMatch(ASKS_ONLY_THE_REST);
  });
});
