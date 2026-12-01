import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const rules = readFileSync(join(contentRoot(), 'prompts/user-messages.md'), 'utf8');
const rule3 = rules.split('\n').find((l) => l.startsWith('3. '))!;
const enforcement = readFileSync(join(__dirname, '..', 'docs/enforcement.md'), 'utf8');

describe('glossary terms in messages to the user', () => {
  it('rule 3 lets brackets carry names only: files, functions and task ids', () => {
    expect(rule3).toMatch(/names? only/i);
    expect(rule3).toMatch(/files?,\s*functions?,?\s*(and |or )?task ids?/i);
  });

  it('rule 3 has a glossary term used as an ordinary word and explained in plain words the first time', () => {
    expect(rule3).toMatch(/glossary term[^\n]{0,80}ordinary word/i);
    expect(rule3).toMatch(/plain words[^\n]{0,60}first time/i);
  });

  it('rule 3 no longer asks for a loopwright term in brackets', () => {
    expect(rule3).not.toMatch(/loopwright term/i);
  });

  it('the enforcement doc no longer lists the five phrases as blocked', () => {
    expect(enforcement).not.toMatch(/loopwright-only phrase/i);
    expect(enforcement).not.toMatch(/stop gate, re-lock, fix round, two-pass, acceptance criteria/i);
  });
});
