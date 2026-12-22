import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

const tester = readContent('agents/tester.md');

describe('tester and a blocked check', () => {
  it('applies the shared rule without copying it', () => {
    expect(lines(tester, /blocked/i, /standards/i)).not.toEqual([]);
    expect(tester).not.toMatch(/outside the project'?s? code/i);
  });

  it('does not take a sandbox failure for the expected failure', () => {
    expect(lines(tester, /blocked|sandbox/i, /expected/i, /\b(never|not)\b/i)).not.toEqual([]);
  });

  it('leaves the test unlocked and reports the blocked check under Needs', () => {
    expect(lines(tester, /blocked/i, /\b(never|not)\b[^.\n]{0,40}\block\b/i, 'Needs')).not.toEqual([]);
  });
});

describe('Test skill and a blocked check', () => {
  it('runs it on the host and gives the tester the result before asking the user', () => {
    expect(
      lines(readSkill('test'), /blocked/i, /\bhost\b/i, /tester/i, /result/i, /before[^\n]{0,80}\bask/i),
    ).not.toEqual([]);
  });
});
