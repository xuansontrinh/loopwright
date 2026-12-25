import { describe, expect, it } from 'vitest';
import { expectSavedBeforeResume } from './answer-order.js';
import { lines, readSkill } from './helpers.js';
import { sectionOf } from './skill-text.js';

const steps = sectionOf(readSkill('test'), 'Steps');

describe('the question about a bug that could not be reproduced', () => {
  it('saves new evidence to the bug report while the task waits, then resumes and starts Test as one call', () => {
    const question = steps.slice(
      steps.indexOf('- Fix tasks, no repro'),
      steps.indexOf('- Fix tasks, the user insists'),
    );
    expectSavedBeforeResume(question, /section "Bug report" --append/, 'stage test');
  });
});

describe.each([
  ['a check that cannot run', '`Needs` names a blocked check', /save answer|add decision/],
  ['what the tester could not cover or needs', '`Uncovered` or `Needs` not empty', /save answer|add decision|edit AC/],
])('the question about %s', (_name, bullet, save) => {
  const step = () => lines(steps, bullet)[0]!;

  it('is recorded as open before the user is asked', () => {
    const wait = step().search(/await-user "[^"]+"/);
    expect(wait, 'an `await-user` with its reason').toBeGreaterThan(-1);
    expect(step().slice(wait)).toMatch(/\b(ask|show)\b/);
  });

  it('ends only after the answer is saved', () => {
    expectSavedBeforeResume(step(), save);
  });
});
