import { describe, expect, it } from 'vitest';
import { codexReviewOf } from './codex-review-verdict.js';
import { validVerdict } from './fake-codex.js';

const check = {
  command: 'npm test',
  failure: '18 of 130 tests failed with empty child process output',
  reason: 'a small node script outside the project also gets no child output',
};
const nothingBlocked = { ...validVerdict, blockedChecks: [] };
const blocked = { ...validVerdict, pass: false, blockedChecks: [check] };

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review blocked checks', () => {
  it.each([
    ['an empty list', nothingBlocked],
    ['a listed check', blocked],
  ])('returns a verdict with %s unchanged', (_name, verdict) => {
    expect(codexReviewOf(verdict)).toEqual({ verdict });
  });

  it('rejects a verdict without the list', () => {
    const { blockedChecks: _, ...verdict } = nothingBlocked;
    expect(codexReviewOf(verdict)).toEqual({ error: expect.stringContaining('not a verdict') });
  });

  it.each([
    ['no command', (({ command: _, ...rest }) => rest)(check)],
    ['no failure', (({ failure: _, ...rest }) => rest)(check)],
    ['no reason', (({ reason: _, ...rest }) => rest)(check)],
    ['a command that is not a string', { ...check, command: 1 }],
  ])('accepts a complete entry but rejects one with %s', (_name, entry) => {
    expect(codexReviewOf(blocked)).toEqual({ verdict: blocked });
    expect(codexReviewOf({ ...blocked, blockedChecks: [entry] })).toEqual({
      error: expect.stringContaining('not a verdict'),
    });
  });
});
