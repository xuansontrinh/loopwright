import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

describe('a new session in Done that goes on with a chosen go-back', () => {
  const setup = readSkill('done').split('\n## Setup')[1]!.split('\n## 1.')[0]!;
  const step = () => {
    const found = lines(setup, 'Going back')[0];
    expect(found, 'a Setup step that goes to "Going back"').toBeDefined();
    return found!;
  };

  it('takes Plan or Test from the recorded decision and asks only when it is not recorded', () => {
    expect(step()).toMatch(/\bPlan\b.{0,20}\bTest\b/i);
    expect(step()).toMatch(/recorded decision|decision[^.;]{0,40}record/i);
    expect(step()).toMatch(/\bask\b[^.;]{0,60}\bonly\b|\bonly\b[^.;]{0,60}\bask\b/i);
    expect(step()).toContain('reopen');
  });

  it('adds no second scope-change line and runs no `stage` command before the `reopen`', () => {
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,60}scope[- ]change/i);
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,80}\bstage\b/i);
    expect(step()).toMatch(/user'?s choice|user chose/i);
    expect(setup.indexOf(step())).toBeLessThan(setup.indexOf('stage done`'));
  });
});
