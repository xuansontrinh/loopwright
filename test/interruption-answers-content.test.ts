import { describe, expect, it } from 'vitest';
import { expectSavedBeforeResume } from './answer-order.js';
import { lines, readContent, readSkill } from './helpers.js';
import { sectionOf } from './skill-text.js';

const RESUME = 'lw.mjs" resume';
const remote = readContent('prompts/remote-operations.md');

describe.each([
  ['an override', readContent('prompts/user-overrides.md'), /add decision/, /\bdo it\b/i],
  ['a remote operation', remote, /save answer/, /\bdo the operation\b/i],
])('the yes to %s', (_name, prompt, save, act) => {
  const asking = sectionOf(prompt, 'Asking');

  it('is saved while the task still waits, before the main thread acts on it', () => {
    const savedAt = asking.search(save);
    expect(savedAt, `a command that saves the yes: ${save}`).toBeGreaterThan(-1);
    const [before, after] = [asking.slice(0, savedAt), asking.slice(savedAt)];
    expect(before).not.toContain(RESUME);
    expect(before).not.toMatch(act);
    expect(after).toContain(RESUME);
    expect(after).toMatch(act);
  });
});

describe('the yes to a remote operation', () => {
  it('is saved with what it covers', () => {
    expect(lines(remote, /save answer/, /\bcover|\bnam(ed?|es|ing)\b|\bexactly\b/i)).not.toEqual([]);
  });

  it('stays saved until the operation is done, and only then `resume` runs', () => {
    const asking = sectionOf(remote, 'Asking');
    const waiting = asking.slice(asking.search(/save answer/), asking.indexOf(RESUME));
    expect(waiting).toMatch(/\bdo the operation\b/i);
  });
});

describe('a new session that finds a saved yes to a remote operation', () => {
  it.each([
    [
      'checks that the branch is unchanged',
      [/\bsession\b/i, /\bsaved\b/i, /\bbranch\b/i, /\bchanged|\bunchanged|\bmoved/i],
    ],
    [
      'checks that the operation has not run yet',
      [/\bsession\b/i, /\bcheck/i, /\b(already|not|yet)\b[^.]{0,40}\b(ran|run|done|happened)\b/i],
    ],
    [
      'asks first when it cannot tell whether the operation ran',
      [/\bask/i, /\b(cannot|can't|unable to|unsure|not sure)\b[^.]{0,60}\b(ran|run|done|happened)\b/i],
    ],
  ])('%s', (_name, needles) => {
    expect(lines(remote, ...needles)).not.toEqual([]);
  });
});

describe('the yes to an edit of a locked test', () => {
  it('is recorded as a decision before the wait ends', () => {
    const [rule] = lines(readSkill('build'), 'approve-edit', 'prompts/user-overrides.md');
    expectSavedBeforeResume(rule, /add decision|\brecord\w*\b[^.;]{0,40}\bdecision\b/i);
  });
});
