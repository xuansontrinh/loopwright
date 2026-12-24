import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

const PROCEDURE = 'prompts/decision-labels.md';

describe('decision labels', () => {
  it('names when each label applies and when to leave a decision unlabeled', () => {
    const rules = readContent(PROCEDURE);
    expect(rules).toMatch(/nothing of the earlier one still holds → `--replaces D<n>`/);
    expect(rules).toMatch(/one slice of a large task and nowhere else → `--slice S<n>`/);
    expect(rules).toMatch(/more than one slice, or you are unsure → no label/);
  });

  it.each(['test', 'build', 'review', 'done', 'flow'])('are pointed to wherever %s records a decision', (name) => {
    const steps = lines(readSkill(name), 'add decision');
    expect(steps).not.toEqual([]);
    for (const step of steps)
      expect(step.split(PROCEDURE).length, step).toBeGreaterThanOrEqual(step.split('add decision').length);
  });

  it.each([
    ['the steps of Plan', () => readSkill('plan'), 3],
    ['the override step', () => readContent('prompts/user-overrides.md'), 1],
  ])('are pointed to, with how a decision is written, by %s that give the whole command', (_name, text, count) => {
    const steps = lines(text(), /add decision --tag asked[^`]*<<'LW_TEXT'/);
    expect(steps).toHaveLength(count);
    for (const step of steps) expect(step).toContain(`written and labeled as \`{{LW_HOME}}/${PROCEDURE}\` says`);
  });

  it('are set in Plan from the first answer on, and on earlier decisions once the slices exist', () => {
    const plan = readSkill('plan');
    expect(lines(plan, 'add decision --tag asked --resolves', PROCEDURE)).toHaveLength(1);
    const pass = plan.indexOf('label each one that matters to one slice only');
    expect(pass).toBeGreaterThan(plan.indexOf('lw.mjs" add slice'));
    expect(plan.slice(pass)).toMatch(/^[^\n]*lw\.mjs" edit D<n> --slice S<n> <\/dev\/null/);
  });
});

describe('a report saved before the session ended', () => {
  it('is dealt with in Build without a new implementer run', () => {
    expect(lines(readSkill('build'), "implementer's report is saved", 'go straight to step 3')).toHaveLength(1);
  });
});
