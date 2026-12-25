import { describe, expect, it } from 'vitest';
import { expectSavedBeforeResume } from './answer-order.js';
import { lines, readContent, readSkill } from './helpers.js';
import { sectionOf } from './skill-text.js';

const review = readSkill('review');
const done = readSkill('done');

/** The only line of `text` that holds all `needles`. */
function onlyLine(text: string, ...needles: (string | RegExp)[]): string {
  const found = lines(text, ...needles);
  expect(found).toHaveLength(1);
  return found[0]!;
}

describe('picked minor findings', () => {
  it('make an ordinary Build of the new plan when siblings were included with them', () => {
    const step = onlyLine(sectionOf(readSkill('build'), 'Setup'), 'Minor findings the user picked in Review');
    expect(step).toMatch(/Siblings included with them[^.]*ordinary Build of the new plan: skip nothing/);
  });

  it.each([
    ['the test skill', () => readSkill('test')],
    ["the tester's instructions", () => readContent('agents/tester.md')],
  ])('let only the test they are about pass in %s', (_name, text) => {
    onlyLine(text(), /when, for that test, the reason asks only to clean up or strengthen the test/);
  });

  it('that were not picked become follow-ups before a new session runs the go-back', () => {
    const step = onlyLine(sectionOf(review, 'Setup'), 'names the go-back to Plan the user chose');
    expect(step).toMatch(/first add the follow-ups still missing for the minor findings the user did not pick/);
  });

  it('go under the new slice when the go-back for the siblings reopened none', () => {
    const step = onlyLine(readSkill('plan'), 'Back in Plan with included siblings');
    expect(step).toMatch(/under the new slice for the siblings when the go-back reopened none/);
  });
});

describe('siblings the user wants as follow-ups only', () => {
  it('have the answer saved before the follow-ups are added and the wait ends', () => {
    const step = onlyLine(review, '- No (follow-ups only)');
    expectSavedBeforeResume(step, /save answer/);
    expect(step.indexOf('add followup')).toBeGreaterThan(step.indexOf('save answer'));
  });

  it.each([
    ['Review', review],
    ['Done', done],
  ])('are not asked about again in a new session in %s, which adds only the missing follow-ups', (_name, skill) => {
    const step = onlyLine(sectionOf(skill, 'Setup'), 'saved answer "follow-ups only"');
    expect(step).toMatch(/add only the follow-ups still missing/);
    expect(step).toMatch(/ask nothing again/);
  });
});

describe('the yes to an override', () => {
  it('ends the interrupted question too when it answers that question', () => {
    const step = onlyLine(readContent('prompts/user-overrides.md'), 'itself the answer to that question');
    expect(step).toMatch(/do not ask it again: end both waits as one call, `[^`]*resume && [^`]*resume`/);
  });

  it('to a fix without a repro test ends the question that was open', () => {
    const step = onlyLine(readSkill('test'), '- Fix tasks, the user insists');
    expect(step).toMatch(/also answers the question that was open[^.]*end that wait too[^.]*do not ask it again/);
  });

  it.each([
    ['Review', review],
    ['Done', done],
  ])('to skip the git hooks in %s is recorded, then acted on, before the waits end', (_name, skill) => {
    expect(onlyLine(skill, 'commit --skip-hooks')).toMatch(
      /after the yes record it as a decision while the task still waits, .*commit --skip-hooks.*only then end the waits/,
    );
  });
});

describe.each(['flow', 'plan', 'fix'])('a goal intake in the %s skill', (name) => {
  it('asks the question that was open before it again', () => {
    const step = onlyLine(sectionOf(readSkill(name), 'Goal intake'), 'open before the intake');
    expect(step).toMatch(/ask it again with the options `lw\.mjs context main` prints/);
    expect(step).toBe(onlyLine(readSkill('flow'), 'open before the intake'));
  });
});

describe('the fresh session offer', () => {
  it('says why a new session does not need the answer', () => {
    const step = onlyLine(sectionOf(readSkill('flow'), 'Fresh session offer'), '- Continue here');
    expect(step).toMatch(/not saved[^.]*new session[^.]*goes on with the next stage/);
  });
});
