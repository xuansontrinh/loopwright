import { describe, expect, it } from 'vitest';
import { readContent, readSkill } from './helpers.js';

const lineWith = (body: string, needle: RegExp) => body.split('\n').find((l) => needle.test(l)) ?? '';

describe('going back keeps the task file header in step', () => {
  it.each(['flow', 'build', 'review'])('loopwright-%s leaves the header stage and plan: draft to reopen', (name) => {
    const line = lineWith(readSkill(name), /lw\.mjs" reopen <plan/);
    expect(line).toContain('sets the header `stage:`');
    expect(line).toContain('`plan: draft`');
    expect(line).toContain('"header": false');
  });

  it('plan skill resumes a reopened task for the added scope and keeps the base commit', () => {
    const body = readSkill('plan');
    expect(lineWith(body, /not a second task/)).toContain('(`reopened` in `status`');
    expect(lineWith(body, /unless the task was reopened/)).toContain('start tasks/<file>.md --force');
  });
});

describe('test stage after a reopen', () => {
  it('test skill scopes a reopened task by its reason and lets the tester re-lock', () => {
    const body = readSkill('test');
    expect(lineWith(body, /Reopened task \(/)).toMatch(/not the first `\[todo\]` slice/);
    expect(lineWith(body, /Never re-lock/)).toContain('after a reopen');
    expect(lineWith(body, /Every in-scope AC/)).toMatch(/may pass/);
  });

  it('tester may edit and re-lock tests in a reopened scope and report passing ones', () => {
    const body = readContent('agents/tester.md');
    expect(body).toMatch(/Reopened task[^\n]*edit the existing locked tests/);
    expect(body).toMatch(/Reopened task:[^\n]*may pass now/);
  });

  it.each([
    ['test skill', readSkill('test')],
    ['tester', readContent('agents/tester.md')],
  ])('%s accepts a passing test that was only cleaned up or strengthened', (_, body) => {
    expect(lineWith(body, /changed contract/)).toMatch(/only to clean up or strengthen the test.*same criterion/);
  });

  it.each([
    ['test skill', readSkill('test'), /Neither this comparison nor the no-repro question below applies/],
    ['tester', readContent('agents/tester.md'), /not a "Cannot reproduce"/],
  ])('%s lets a reopened repro test pass on a fix but not a new one', (_, body, notNoRepro) => {
    const line = lineWith(body, /`\[repro\]` test already locked in this task/);
    expect(line).toMatch(/only to clean it up or strengthen it.*may pass.*(lock it|is locked) again/);
    expect(line).toMatch(notNoRepro);
    expect(line).toContain('A new `[repro]` test must still fail first');
  });
});
