import { describe, expect, it } from 'vitest';
import { lines, readContent } from './helpers.js';

const reviewer = readContent('prompts/reviewer.md');
const changeReview = reviewer.split('## Change review')[1]!.split('\n## ')[0]!;
const output = reviewer.split('\n## Output')[1]!;

describe('reviewer procedure approach advice', () => {
  it('sets advice none when blocking is empty', () => {
    expect(lines(reviewer, /advice/, /none/, /blocking/, /empty/i)).not.toEqual([]);
  });

  it('gives patch or replan with a reason when there are blocking findings', () => {
    expect(lines(reviewer, /advice/, /patch/, /replan/, /reason|why/i)).not.toEqual([]);
  });

  it('says replan means the findings cannot be fixed without reworking the plan approach', () => {
    expect(lines(reviewer, /replan/, /approach/, /without/i)).not.toEqual([]);
  });

  it('leans toward replan in a change review when a blocking finding repeats an earlier place or kind', () => {
    const rule = lines(changeReview, /replan/, /repeat/i);
    expect(rule.some((l) => /place/.test(l) && /kind/.test(l))).toBe(true);
  });

  it('shows an approach in the Output example', () => {
    const example = output.split('\n').find((l) => l.startsWith('{"pass"'))!;
    const { approach } = JSON.parse(example);
    expect(approach).toBeDefined();
    expect(['patch', 'replan']).toContain(approach.advice);
    expect(typeof approach.why).toBe('string');
  });
});
