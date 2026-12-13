import { describe, expect, it } from 'vitest';
import { readContent, readRepoFile } from './helpers.js';

const linesAbout = (text: string, word: RegExp) => text.split('\n').filter((l) => word.test(l));
const tester = readContent(`agents/tester.md`);
const enforcement = readRepoFile('docs/enforcement.md');

describe('unlock in the tester instructions', () => {
  const text = linesAbout(tester, /lw\.mjs\W+unlock/).join('\n');

  it('tells the tester to unlock a locked test file it deletes', () => {
    expect(text).toMatch(/delet/i);
  });

  it('limits unlock to the Test stage', () => {
    expect(text).toMatch(/Test stage|stage test|in Test/i);
  });
});

describe('unlock in the enforcement docs', () => {
  const text = linesAbout(enforcement, /lw\.mjs unlock/).join('\n');

  it('describes lw.mjs unlock', () => {
    expect(text).not.toBe('');
  });

  it('says unlock works in the Test stage only', () => {
    expect(text).toMatch(/Test stage|stage test|in Test/i);
  });

  it('says an unlock after Build began counts like a re-lock', () => {
    expect(text).toMatch(/re-lock/i);
  });
});
