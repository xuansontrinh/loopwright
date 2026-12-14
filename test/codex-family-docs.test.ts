import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';

const doc = readRepoFile('docs/configuration.md');
const familyLines = doc
  .split('\n')
  .filter((l) => /family|famil/i.test(l) || /astra/.test(l))
  .join('\n');

describe('Codex model family names in the configuration doc', () => {
  it('explains a family name picks the newest listed model of that family', () => {
    expect(familyLines).toMatch(/family/i);
    expect(familyLines).toMatch(/newest/i);
    expect(familyLines).toMatch(/`sol`|`terra`|`luna`/);
  });

  it('names both settings that accept a family name', () => {
    expect(familyLines).toContain('models.crossAgentReviewer.codex');
    expect(familyLines).toMatch(/models\.codex/);
  });

  it('says astra is the default', () => {
    expect(familyLines).toMatch(/default[^\n]*`astra`/i);
  });

  it('says a full model name is a pin used for benchmarking', () => {
    expect(familyLines).toMatch(/pin/i);
    expect(familyLines).toMatch(/benchmark/i);
  });

  it('says agent files pick up a newer model only at the next update', () => {
    expect(familyLines).toMatch(/next `?update`?|only[^\n]*update|re-?run `?update/i);
  });

  it('tells old installs to change gpt-6.2-astra to astra', () => {
    expect(familyLines).toMatch(/(change|replace|switch)[^.\n]*\bto `astra`/i);
  });
});
