import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const sentences = lines(readSkill('build'), 'add work-item', 'On a fix round, before you spawn')
  .join(' ')
  .split(/(?<=[.;]) /);

describe('build skill fix round work items', () => {
  it('makes findings of one review about the same problem one work item that names every place', () => {
    const merged = sentences.filter((s) => /same problem/i.test(s)).join(' ');
    expect(merged).toMatch(/one (?:review|round)/i);
    expect(merged).toMatch(/one work item/i);
    expect(merged).toMatch(/every (?:place|location)|(?:each|all) (?:the )?(?:places?|locations?)/i);
  });

  it('keeps different problems at one place apart', () => {
    const apart = sentences.filter((s) => /different problems/i.test(s)).join(' ');
    expect(apart).toMatch(/(?:same|one) (?:place|location)/i);
    expect(apart).toMatch(/separate|own work item|one work item each/i);
  });
});
