import { describe, expect, it } from 'vitest';
import { codexEnv, doctor, okChecks, startedRepo } from './fake-codex.js';
import { runLw } from './helpers.js';

const finding = { location: 'a:1', expectation: 'x', proof: 'y', impact: 'high', confidence: 'high' };
const passing = {
  pass: true,
  blocking: [],
  undecided: [],
  droppedCount: 0,
  siblings: [],
  approach: { advice: 'none', why: 'nothing blocks' },
};
const failing = (advice: string) => ({
  ...passing,
  pass: false,
  blocking: [finding],
  approach: { advice, why: 'the findings share one cause' },
});

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review approach', () => {
  const review = (verdict: unknown) => {
    const r = runLw(startedRepo({ codexModel: 'inherit' }), ['codex-review'], 'prompt\n', {
      PATH: codexEnv(true).PATH,
      FAKE_DOCTOR_OUT: doctor(okChecks),
      FAKE_EXEC_VERDICT: JSON.stringify(verdict),
    });
    expect(r.stdout, r.stderr).not.toBe('');
    return JSON.parse(r.stdout);
  };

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
