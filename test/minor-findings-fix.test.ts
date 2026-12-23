import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const review = readSkill('review');
const build = readSkill('build');

describe('minor findings the user picks', () => {
  it('become work items', () => {
    expect(lines(build, /pick/i, /minor/i, /work item/i)).not.toEqual([]);
  });

  it('go through Build and get one change review', () => {
    expect(lines(review, /pick/i, /loopwright-build/, /one change review/i)).not.toEqual([]);
  });

  it('go back to Test when they sit inside a locked test, which the list says next to them', () => {
    expect(lines(review, /pick/i, /locked test/i, /back to Test/, /next to/i)).not.toEqual([]);
    expect(lines(review, /pick/i, /locked test/i, /reopen test/)).not.toEqual([]);
  });
});

describe('after the user answered the list', () => {
  it('records the answer', () => {
    expect(lines(review, /lw\.mjs" add minor-answer/)).not.toEqual([]);
  });

  it('sends new minor findings straight to follow-ups without a question', () => {
    expect(
      lines(review, /new minor findings/i, /follow-?ups?/i, /without (a|another) question|not asked/i),
    ).not.toEqual([]);
  });
});
