import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';
import { readContent, readSkill } from './helpers.js';

const PROCEDURE = 'prompts/blocked-branch.md';

describe('the blocked-branch procedure file', () => {
  it('exists', () => {
    expect(existsSync(`${contentRoot()}${PROCEDURE}`)).toBe(true);
  });

  it('runs await-user before the question, offers a new branch or skip, and runs resume after the answer', () => {
    const text = readContent(PROCEDURE);
    const awaitUser = text.indexOf('await-user');
    const resume = text.indexOf('resume');
    expect(awaitUser).toBeGreaterThan(-1);
    expect(resume).toBeGreaterThan(awaitUser);
    expect(text).toMatch(/lw\.mjs" branch/);
    expect(text).toMatch(/suggest/i);
    expect(text).toMatch(/skip/i);
  });

  it('does not list the blocked branch names', () => {
    expect(readContent(PROCEDURE)).not.toMatch(/\bmaster\b|protectedBranches/);
  });
});

describe.each(['review', 'done'])('the %s skill', (name) => {
  const skill = readSkill(name);

  it('points to the blocked-branch procedure', () => {
    expect(skill).toContain(PROCEDURE);
  });

  it('does not list the blocked branch names', () => {
    expect(skill).not.toMatch(/\bmaster\b|protectedBranches/);
  });
});
