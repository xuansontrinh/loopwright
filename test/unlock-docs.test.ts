import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const linesAbout = (text: string, word: RegExp) => text.split('\n').filter((l) => word.test(l));
const tester = readFileSync(`${contentRoot()}agents/tester.md`, 'utf8');
const enforcement = readFileSync(new URL('../docs/enforcement.md', import.meta.url), 'utf8');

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
