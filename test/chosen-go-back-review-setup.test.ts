import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

describe('a new session that goes on with a chosen go-back to Plan', () => {
  const setup = readSkill('review').split('\n## Setup')[1]!.split('\n## Passes')[0]!;
  const step = () => {
    const found = lines(setup, 'reopen plan', 'Outcome')[0];
    expect(found, 'a Setup step that runs the `reopen plan` of an Outcome bullet').toBeDefined();
    return found!;
  };

  it('runs the `reopen plan` with its slices, then /loopwright-plan', () => {
    expect(step()).toMatch(/--slice|\bslices\b/);
    expect(step()).toContain('/loopwright-plan');
  });

  it('adds no second scope-change line and runs no review pass or `stage` command before it', () => {
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,60}scope[- ]change/i);
    expect(step()).toMatch(/\b(no|not|never|without|nor|skip)\b[^.;]{0,60}(review pass|Passes)/i);
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,80}\bstage\b/i);
    expect(step()).toMatch(/user'?s choice|user chose/i);
  });
});
