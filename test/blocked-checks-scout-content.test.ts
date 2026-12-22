import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

const scout = readContent('agents/scout.md');
const plan = readSkill('plan');

describe('scout and a blocked check', () => {
  it('applies the shared rule without copying it', () => {
    expect(lines(scout, /blocked check/i, '{{LW_HOME}}/prompts/standards.md')).not.toEqual([]);
    expect(scout).not.toMatch(/outside the project'?s? code/i);
  });

  it('may run the small command that proves the sandbox limit', () => {
    expect(lines(scout, /Bash|\brun\b/i, /small command|proof command|probe\.mjs/i)).not.toEqual([]);
  });

  it('reports the command, what failed and why the sandbox is the likely cause', () => {
    expect(
      lines(
        scout,
        /blocked check/i,
        /\bcommand\b/i,
        /what failed|\bfailure\b/i,
        /why[^.\n]{0,20}sandbox|sandbox[^.\n]{0,30}cause/i,
      ),
    ).not.toEqual([]);
  });

  it('never reports a blocked check as the reported symptom', () => {
    expect(lines(scout, /blocked/i, /\b(never|not)\b[^.\n]{0,60}symptom/i)).not.toEqual([]);
  });
});

describe('Plan skill and a blocked check from the scout', () => {
  it('takes the result as unknown, not as evidence of the bug', () => {
    expect(lines(plan, /blocked check/i, /\bunknown\b/i, /\b(never|not)\b[^.\n]{0,40}evidence/i)).not.toEqual([]);
  });

  it('says so to the user', () => {
    expect(lines(plan, /blocked check/i, /\b(tell|say)s?\b[^.\n]{0,40}\buser\b/i)).not.toEqual([]);
  });

  it('runs nothing on the host and asks no new question for it', () => {
    expect(
      lines(
        plan,
        /blocked check/i,
        /\b(run(s)? nothing|nothing (is )?run|(never|not) run)\b[^.\n]{0,40}\bhost\b/i,
        /\bno (new )?(question|gate)|\b(never|not) ask|\basks? nothing/i,
      ),
    ).not.toEqual([]);
  });
});
