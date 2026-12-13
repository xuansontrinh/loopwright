import { describe, expect, it } from 'vitest';
import { readContent, readRepoFile } from './helpers.js';

const rules = readContent('prompts/user-messages.md');
const rule3 = rules.split('\n').find((l) => l.startsWith('3. '))!;
const enforcement = readRepoFile('docs/enforcement.md');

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
