import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';
import { readContent, readSkill } from './helpers.js';

const SKILLS = ['flow', 'plan', 'test', 'build', 'review', 'done'];
const STEP = /simplify (cuts?|question|step|section|apply|runs)|simplifier|apply pending|- Simplify:/i;

describe('content without the Simplify step', () => {
  it('ships no simplifier procedure file', () => {
    expect(existsSync(join(contentRoot(), 'prompts/simplifier.md'))).toBe(false);
  });

  it.each(SKILLS)('the %s skill does not mention Simplify', (name) => {
    expect(readSkill(name)).not.toMatch(STEP);
  });

  it.each(readdirSync(join(contentRoot(), 'agents')))('agent file %s does not mention Simplify', (file) => {
    expect(readContent(`agents/${file}`)).not.toMatch(STEP);
  });

  it.each(readdirSync(join(contentRoot(), 'prompts')))('prompt file %s does not mention Simplify', (file) => {
    expect(readContent(`prompts/${file}`)).not.toMatch(STEP);
  });

  it('keeps the implementer own cleanup pass as step 5', () => {
    expect(readContent('agents/implementer.md')).toMatch(/^5\. .*diff against the base commit/m);
  });
});
