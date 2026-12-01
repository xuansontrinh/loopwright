import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const read = (rel: string) => readFileSync(`${contentRoot()}${rel}`, 'utf8');
const PROCEDURE = 'prompts/blocked-branch.md';

describe('the blocked-branch procedure file', () => {
  it('exists', () => {
    expect(existsSync(`${contentRoot()}${PROCEDURE}`)).toBe(true);
  });

  it('runs await-user before the question, offers a new branch or skip, and runs resume after the answer', () => {
    const text = read(PROCEDURE);
    const awaitUser = text.indexOf('await-user');
    const resume = text.indexOf('resume');
    expect(awaitUser).toBeGreaterThan(-1);
    expect(resume).toBeGreaterThan(awaitUser);
    expect(text).toMatch(/lw\.mjs" branch/);
    expect(text).toMatch(/suggest/i);
    expect(text).toMatch(/skip/i);
  });

  it('does not list the blocked branch names', () => {
    expect(read(PROCEDURE)).not.toMatch(/\bmaster\b|protectedBranches/);
  });
});

describe.each(['review', 'done'])('the %s skill', (name) => {
  const skill = read(`skills/loopwright-${name}/SKILL.md`);

  it('points to the blocked-branch procedure', () => {
    expect(skill).toContain(PROCEDURE);
  });

  it('does not list the blocked branch names', () => {
    expect(skill).not.toMatch(/\bmaster\b|protectedBranches/);
  });
});
