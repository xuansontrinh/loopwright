import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile } from './helpers.js';
import { codexReviewOf } from './hooks/codex-review-verdict.js';

const standards = readContent('prompts/standards.md');
const reviewer = readContent('prompts/reviewer.md');

describe('shared rule for blocked checks', () => {
  it('needs a small command outside the project code to show the same limit', () => {
    expect(standards).toMatch(/sandbox/i);
    expect(standards).toMatch(/small command outside the project'?s? code/i);
    expect(standards).toMatch(/same limit/i);
  });

  it('stops a hanging check after a time limit and counts it as blocked', () => {
    expect(lines(standards, /hang/i, /time limit/i, /blocked/i)).not.toEqual([]);
  });

  it.each([
    ['content/prompts/glossary.md', readContent('prompts/glossary.md')],
    ['GLOSSARY.md', readRepoFile('GLOSSARY.md')],
  ])('defines the term in %s', (_name, glossary) => {
    expect(glossary).toMatch(/^- \*\*blocked check\*\*/im);
  });
});

describe('reviewer procedure for blocked checks', () => {
  it('applies the shared rule without copying it', () => {
    expect(lines(reviewer, /blocked check|sandbox/i, /standards/i)).not.toEqual([]);
    expect(reviewer).not.toMatch(/outside the project'?s? code/i);
  });

  it('lists a blocked check in blockedChecks', () => {
    expect(lines(reviewer, /blocked check/i, /\blist\b.*blockedChecks.*instead of reporting a finding/i)).not.toEqual(
      [],
    );
  });

  it('keeps a defect proven another way Blocking', () => {
    expect(
      lines(reviewer, /blocked|sandbox/i, /prov(es?|en)\b[^.]*(another|other|different) way/i, /Blocking/i),
    ).not.toEqual([]);
  });

  it('never reports a claim as false only because the sandbox blocked the rerun', () => {
    expect(lines(reviewer, /claim/i, /false/i, /blocked|sandbox/i, /never|not/i)).not.toEqual([]);
  });

  it('sets pass to false while blockedChecks is not empty', () => {
    expect(lines(reviewer, '**Verdict rule.**', 'blockedChecks', /empty/i)).not.toEqual([]);
  });

  it.skipIf(process.platform === 'win32')('shows a JSON example with blockedChecks that fits the schema', () => {
    const block = reviewer.split('Shape:')[1]!.match(/```[^\n]*\n([\s\S]*?)```/)![1]!;
    const example = JSON.parse(block);
    expect(example).toHaveProperty('blockedChecks');
    expect(codexReviewOf(example)).toEqual({ verdict: example });
  });
});
