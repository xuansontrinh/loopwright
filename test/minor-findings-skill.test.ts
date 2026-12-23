import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const review = readSkill('review');

describe('review skill and minor findings', () => {
  it('records the minor findings of every round, failed or passed', () => {
    expect(lines(review, /lw\.mjs" add minor(?!-)/, /every round/i)).not.toEqual([]);
  });

  it('passes a review that has only minor findings', () => {
    expect(review).toMatch(/\bonly\b[^.\n]*\bminor\b[^\n]*(verdict pass|passes)/i);
  });

  it('shows them at the final pass only: the task review or the whole-branch review, never a slice review', () => {
    expect(lines(review, /minor/i, /final pass/i, /whole-branch/i, /(never|not) after a slice/i)).not.toEqual([]);
  });

  it('shows them all as one list with one question', () => {
    expect(lines(review, /minor/i, /\ball\b/i, /one list/i, /one question/i)).not.toEqual([]);
  });

  it('words the list in plain words following the rules file', () => {
    expect(lines(review, /minor/i, /one list/i, /plain words following the rules file/i)).not.toEqual([]);
  });

  it('waits for the user before asking about them', () => {
    expect(lines(review, /^Human gates:/, /minor/i)).not.toEqual([]);
  });

  it('turns the findings the user does not pick into follow-ups', () => {
    expect(lines(review, /(not|n't) pick|unpicked/i, /add followup/)).not.toEqual([]);
  });
});
