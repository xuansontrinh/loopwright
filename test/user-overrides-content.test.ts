import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile } from './helpers.js';

const text = () => readContent('prompts/user-overrides.md');

describe('the instructions for a user who insists on something a rule refuses', () => {
  it('say the user has the final say', () => {
    expect(text()).toMatch(/final say/i);
  });

  it('give one warning with what could go wrong and a safer way', () => {
    const warning = lines(
      text(),
      /\b(one|a single) (clear )?warning\b|\bwarn\w*[^.\n]{0,20}\bonce\b/i,
      /go(es)? wrong/i,
      /safer/i,
    );
    expect(warning).not.toEqual([]);
  });

  it('do it after a yes, without refusing or asking again', () => {
    expect(text()).toMatch(/after (a|the|that|their|the user's) yes/i);
    expect(lines(text(), /\b(without|never|not|no)\b/i, /refus/i, /again/i)).not.toEqual([]);
  });

  it('cover that one case only', () => {
    expect(text()).toMatch(/\b(that|this) one\b|\bone case\b|\bonly (for )?(that|this)\b/i);
  });

  it('record it as an asked decision', () => {
    expect(lines(text(), /\basked\b/, /decision/i)).not.toEqual([]);
  });

  it('never offer it unasked', () => {
    expect(lines(text(), /\b(never|not)\b/i, /\boffer/i)).not.toEqual([]);
  });

  it('keep it to the main thread, away from subagents', () => {
    expect(text()).toMatch(/main thread/i);
    expect(lines(text(), /subagent/i, /\b(never|not|only)\b/i)).not.toEqual([]);
  });

  it('leave the refusals that keep the task records correct', () => {
    expect(text()).toMatch(/records?\b[^.\n]{0,30}\b(correct|right)|\bcorrect\b[^.\n]{0,30}\brecords?\b/i);
  });
});

describe.each([
  ['the shipped glossary', () => readContent('prompts/glossary.md')],
  ['the root glossary', () => readRepoFile('GLOSSARY.md')],
])('%s', (_name, glossary) => {
  it('defines override', () => {
    expect(lines(glossary(), /^- \*\*override\*\*.*: \S/)).not.toEqual([]);
  });
});
