import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const buildLine = lines(readSkill('build'), 'or wants to go back: offer that')[0];
const flowLine = lines(readSkill('flow'), 'Going back is the user')[0];

describe('a skill that offers going back names the slices it redoes', () => {
  it.each([
    ['build', buildLine],
    ['flow', flowLine],
  ])('the %s skill passes --slice to reopen, listing exactly the slices the go-back redoes', (_skill, line) => {
    expect(line).toMatch(/reopen <plan\|test>.*--slice S<n>/);
    expect(line).toContain('exactly the slices the go-back redoes');
  });

  it('the Build skill says the flag replaces the default and the slice being built is listed only when it is redone too', () => {
    expect(buildLine).toContain('replaces');
    expect(buildLine).toMatch(/slice being built.*redone too/);
  });

  it('the flow skill says the flag replaces the default of the current slice or, from Done, the whole branch', () => {
    expect(flowLine).toContain('replaces');
    expect(flowLine).toContain('current slice');
    expect(flowLine).toContain('whole branch');
  });
});
