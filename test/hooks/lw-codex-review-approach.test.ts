import { describe, expect, it } from 'vitest';
import { codexReviewOf as review } from './codex-review-verdict.js';
import { validVerdict as passing } from './fake-codex.js';

const finding = { location: 'a:1', expectation: 'x', proof: 'y', scenario: 'z', impact: 'high', confidence: 'high' };
const failing = (advice: string) => ({
  ...passing,
  pass: false,
  blocking: [finding],
  approach: { advice, why: 'the findings share one cause' },
});

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review approach', () => {
  it.each([
    ['a passing verdict with advice none', passing],
    ['blocking findings with advice patch', failing('patch')],
    ['blocking findings with advice replan', failing('replan')],
  ])('accepts %s', (_name, verdict) => {
    expect(review(verdict)).toEqual({ verdict });
  });

  it.each([
    ['no approach', (({ approach: _, ...rest }) => rest)(passing)],
    ['an unknown advice', failing('rework')],
    ['an approach without why', { ...passing, approach: { advice: 'none' } }],
  ])('rejects a verdict with %s', (_name, verdict) => {
    const out = review(verdict);
    expect(out).not.toHaveProperty('verdict');
    expect(out.error).toContain('not a verdict');
  });
});
