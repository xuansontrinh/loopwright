import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const RULES_REF = '{{LW_HOME}}/prompts/commit-and-pr.md';

const rules = readFileSync(`${contentRoot()}prompts/commit-and-pr.md`, 'utf8');
const skill = (name: string) => readFileSync(`${contentRoot()}skills/loopwright-${name}/SKILL.md`, 'utf8');
const done = skill('done');
const review = skill('review');
const doneDrafting = done.split('\n## 3. Commit message and PR description')[1]!.split(/\n## Going back/)[0]!;
const doneFollowUps = done.split('\n## 2. Parked follow-ups')[1]!.split('\n## 3.')[0]!;
const sliceCommit = review.split('Large, after a slice review passes')[1]!.split('\n  - Approved')[0]!;

describe('commit-and-pr rules file', () => {
  it('is laid out as a scope paragraph, numbered rules with Why lines, then examples', () => {
    const rulesAt = rules.indexOf('## Rules');
    const examplesAt = rules.indexOf('## Examples');
    expect(rulesAt).toBeGreaterThan(0);
    expect(examplesAt).toBeGreaterThan(rulesAt);
    const numbered = rules.slice(rulesAt, examplesAt).match(/^\d+\. /gm) ?? [];
    expect(numbered.length).toBeGreaterThanOrEqual(4);
    expect(rules.slice(rulesAt, examplesAt).match(/Why:/g)!.length).toBeGreaterThanOrEqual(numbered.length);
  });

  it('shapes a commit message as an imperative subject of 72 characters or less and a body of about 5 lines', () => {
    expect(rules).toMatch(/imperative/i);
    expect(rules).toContain('72');
    expect(rules).toMatch(/about 5 lines/i);
    expect(rules).toMatch(/why the change was made/i);
    expect(rules).toMatch(/rejected option[^.\n]*(only when|only if)[^.\n]*future reader/i);
  });

  it('shapes a PR description as a short summary, how it was checked, and only decisions a reviewer would question', () => {
    expect(rules).toMatch(/1.3 sentences/);
    expect(rules).toMatch(/how it was checked/i);
    expect(rules).toMatch(/decisions a reviewer would question/i);
    expect(rules).toMatch(/one line each/i);
    expect(rules).toMatch(/only when (they|it) ha(s|ve) content/i);
  });

  it('requires plain words and keeps task ids out', () => {
    expect(rules).toMatch(/plain words/i);
    expect(rules).toMatch(/stage names/i);
    expect(rules).toMatch(/locked tests/i);
    expect(rules).toMatch(/task ids/i);
    expect(rules).toContain('A change to loopwright itself still names the feature it changes.');
    expect(rules).not.toMatch(/as in this repo/i);
    expect(rules).toMatch(/in backticks/i);
    expect(rules).toMatch(/soft/i);
  });

  it('covers issue text as well as commits and PRs', () => {
    expect(rules).toMatch(/issue/i);
    expect(rules).toMatch(/ticket|follow-up/i);
  });

  it('has one Before and After example each for a commit message, a PR description and issue text', () => {
    const examples = rules.split('## Examples')[1]!;
    expect(examples.match(/\*\*Before:?\*?\*?/g)).toHaveLength(3);
    expect(examples.match(/\*\*After:?\*?\*?/g)).toHaveLength(3);
    expect(examples).toMatch(/commit/i);
    expect(examples).toMatch(/\bPR\b/);
    expect(examples).toMatch(/issue/i);
  });
});

describe('Done and Review point to the commit-and-pr rules', () => {
  it('Done points to the file for the commit message and PR description', () => {
    expect(doneDrafting).toContain(RULES_REF);
  });

  it('Done points to the file for follow-up issue text', () => {
    expect(doneFollowUps).toContain(RULES_REF);
  });

  it('Review points to the file for the slice commit message', () => {
    expect(sliceCommit).toContain(RULES_REF);
  });

  it('Done no longer asks for decision and rejected option lists or an assumptions section', () => {
    expect(doneDrafting).not.toMatch(/key decisions/i);
    expect(doneDrafting).not.toMatch(/rejected options/i);
    expect(doneDrafting).not.toMatch(/notable assumptions/i);
  });

  it('Done marks the task-record PR sections as appearing only when they have content', () => {
    expect(doneDrafting).not.toMatch(/for every kind of task/i);
    expect(doneDrafting.match(/only when (it|they) ha(s|ve) content/gi)!.length).toBeGreaterThanOrEqual(1);
    expect(doneDrafting).toContain('## Follow-ups');
  });
});

describe('other files name the commit-and-pr rules', () => {
  it.each([
    ['content/prompts/user-messages.md', `${contentRoot()}prompts/user-messages.md`],
    ['CLAUDE.md', `${contentRoot()}../CLAUDE.md`],
    ['docs/installation.md', `${contentRoot()}../docs/installation.md`],
    ['docs/enforcement.md', `${contentRoot()}../docs/enforcement.md`],
  ])('%s mentions commit-and-pr.md', (_name, path) => {
    expect(readFileSync(path, 'utf8')).toContain('commit-and-pr.md');
  });

  it('user-messages no longer says commit messages and PR descriptions keep their own rules', () => {
    const text = readFileSync(`${contentRoot()}prompts/user-messages.md`, 'utf8');
    expect(text).not.toMatch(/keep their own rules/);
  });
});
