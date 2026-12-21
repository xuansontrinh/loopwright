import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

describe('the Review skill after a pass', () => {
  const body = readSkill('review');

  it('marks every slice of the scope passed and builds a remaining tested slice before any todo slice', () => {
    const line = lines(body, /for every slice in the scope/)[0];
    const tested = line.indexOf('a `[tested]` slice remains');
    const todo = line.indexOf('else a `[todo]` slice remains');
    expect(line).toContain('mark S<n> passed');
    expect(tested).toBeGreaterThan(-1);
    expect(todo).toBeGreaterThan(tested);
    expect(line.slice(tested, todo)).toContain('/loopwright-build');
  });

  it('asks the fresh-context question only when no tested slice remains', () => {
    const line = lines(body, /continue here or continue in a fresh context/)[0];
    expect(line).toMatch(/no slice `\[tested\]` remains and a \[todo\] slice remains/);
  });

  it('gives the reviewer every slice of the scope and no claim that earlier slices passed', () => {
    const line = lines(body, /Blind pass\./)[0];
    expect(line).toContain('naming every slice id of the scope');
    expect(line).not.toContain('earlier slices passed');
  });

  it('passes --slice on the blocking go-back to Plan', () => {
    const line = lines(body, /reopen plan "blocking findings show the approach is wrong"/)[0];
    expect(line).toContain('--slice S<n>,S<m>');
  });
});
