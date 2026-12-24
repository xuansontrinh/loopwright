import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const QUESTIONED = /\bdecisions?\b[^.;]{0,80}\bquestion|\bquestion(s|ed)?\b[^.;]{0,40}\bdecisions?\b/i;

describe('going back to Plan because the approach is wrong', () => {
  it('gives a reason that names the findings and the decisions they question', () => {
    const step = itemsOf(sectionOf(readSkill('review'), 'Outcome')).find(
      (i) => /\breplan\b/.test(i) && /" reopen plan ["']/.test(i),
    )!;
    const reason = /" reopen plan ["']([^"']*)["']/.exec(step)![1];
    expect(reason).toMatch(/<[^>]+>/);
    expect(step).toMatch(QUESTIONED);
    expect(step).toMatch(/\b(names?|naming|lists?|listing)\b[^.;]{0,60}\bfindings?\b|<[^>]*\bfindings?\b[^>]*>/i);
  });

  it('makes Plan reopen the questioned decisions and keep the rest', () => {
    const [step] = lines(sectionOf(readSkill('plan'), 'Setup'), 'returning to Plan', '`reopened`');
    expect(step).toMatch(QUESTIONED);
    expect(step).toMatch(/\bkeep\b[^.;]{0,60}\b(rest|others?)\b/i);
  });
});
