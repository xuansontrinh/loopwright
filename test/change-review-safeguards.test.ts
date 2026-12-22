import { describe, expect, it } from 'vitest';
import { readContent, readSkill } from './helpers.js';

const review = readSkill('review');
const changeReview = review.split('**Change review.**')[1]!.split('\n3. ')[0]!;
const reviewer = readContent('prompts/reviewer.md');
const fix = reviewer.split('## Fix tasks')[1]!.split('\n## ')[0]!;
const precompact = readContent('hooks/precompact-instructions.mjs');

describe('change review safeguards', () => {
  it('falls back to the blind pass when a failed verdict left no saved finding', () => {
    expect(changeReview).toContain('`verdict.pass` is false in `brief`');
    expect(changeReview).toMatch(/none blocking or undecided although the last verdict failed[^\n]*run the blind pass/);
  });

  it('asks compaction to keep the last round findings word for word until the next verdict', () => {
    expect(precompact).toContain('findings sent to Build');
    expect(precompact).toContain('undecided findings not yet asked');
    expect(precompact).toContain('until the next verdict');
  });

  it('checks the fix root-cause rule against the base diff, not the change-review diff', () => {
    expect(fix).toContain('the diff against the base commit');
    expect(fix).toContain('in a change review this was checked in an earlier round and is not checked again');
  });
});
