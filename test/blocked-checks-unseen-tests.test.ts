import { describe, expect, it } from 'vitest';
import { readContent, readSkill } from './helpers.js';

const tester = readContent('agents/tester.md');
const testSkill = readSkill('test');

describe('a test file that waits for a host result', () => {
  it.each([
    ['the tester', tester, 'do not lock any file that holds a blocked test, since a lock covers the whole file'],
    ["the tester's lock step", tester, 'except a file that still waits for a host result'],
    ['the Test skill', testSkill, 'the file that holds that test stays unlocked, so do not lock it yourself'],
    ["the Test skill's missing-lock step", testSkill, 'unless it still waits for the host result of a blocked check'],
  ])('is not locked by %s', (_, text, sentence) => {
    expect(text).toContain(sentence);
  });
});

describe('a blocked test that cannot run on the host', () => {
  it.each([
    ['the user is asked', 'Only when it cannot run, ask the user (make it runnable, or go on without it).'],
    [
      'it is locked unseen only on that choice, which is recorded',
      'Go on without it → lock the file yourself, record the choice with `add decision --tag asked --from Tester`, and tell the user these tests were never seen to fail.',
    ],
    [
      "a fix's repro test goes on without a run only when the user insists",
      "For a fix's `[repro]` test the second option there is to stop the task, as in (c) below: it goes on without a run only when the user insists",
    ],
    [
      'the later checks do not raise it again',
      'or that the user chose to go on without, is settled: the checks below do not raise it again, neither under `Needs` nor for its missing failure excerpt',
    ],
  ])('%s', (_, sentence) => {
    expect(testSkill).toContain(sentence);
  });
});
