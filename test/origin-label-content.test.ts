import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

const SOURCES = ['Planner', 'Reviewer', 'Tester', 'Implementer', 'User', 'Main thread'];

const FILES = [
  ...['flow', 'plan', 'fix', 'park', 'explore', 'test', 'build', 'review', 'done'].map((n) => [n, readSkill(n)]),
  ...['scout', 'tester', 'implementer', 'reviewer'].map((n) => [n, readContent(`agents/${n}.md`)]),
] as [string, string][];

/** The one line of `text` that holds every needle. */
function step(text: string, ...needles: (string | RegExp)[]): string {
  const found = lines(text, ...needles);
  expect(found, needles.join(' + ')).toHaveLength(1);
  return found[0]!;
}

describe('skill and agent files', () => {
  it('tell no one to start an entry with a round id or Deviation:', () => {
    const typed = /(?:starts|starting) with [^.;]*(?:R<n>|`Deviation:`)|on stdin `R<n>`/;
    expect(FILES.filter(([, text]) => typed.test(text)).map(([name]) => name)).toEqual([]);
  });

  it('name the source where Build adds a work item for a finding and for a deviation', () => {
    const fixRound = step(readSkill('build'), 'add work-item', 'On a fix round, before you spawn');
    expect(fixRound).toContain('--from Reviewer');
    expect(fixRound).toContain('--from User');
  });

  it('name the source where Build sends a deviation back or records it as accepted', () => {
    const deviations = step(readSkill('build'), 'await-user "deviations in build"');
    expect(deviations).toContain('--from User');
    expect(deviations).toContain('--from Implementer');
  });

  it('name the source and the review round where Review adds a picked minor finding', () => {
    const picked = step(readSkill('review'), 'Picked, outside locked tests');
    expect(picked).toContain('--from Reviewer');
    expect(picked).toContain('--round');
  });

  it('name the source wherever Review makes a finding a follow-up', () => {
    const steps = lines(readSkill('review'), 'lw.mjs" add followup');
    expect(steps).not.toEqual([]);
    for (const s of steps) expect(s).toContain('--from Reviewer');
  });

  it('name the source where Test records the answer to a gap the tester reported', () => {
    expect(step(readSkill('test'), '`Uncovered` or `Needs` not empty')).toContain('--from Tester');
  });

  it('name the source where the implementer adds its own work item', () => {
    expect(step(readContent('agents/implementer.md'), 'add work-item')).toContain('--from Implementer');
  });

  it('count the rounds of a scope by their slice-first form', () => {
    expect(step(readSkill('review'), 'Fix round `k`')).not.toContain('`- R` lines');
  });
});

describe('docs', () => {
  const reference = readRepoFile('docs/enforcement.md');

  it('the writer reference shows the label and every name it can hold', () => {
    const described = lines(reference, /\[from [A-Z][^\]]*, after S\d+ R\d+\]/).join('\n');
    for (const name of SOURCES) expect(described).toContain(name);
    expect(described).toContain('--from');
    expect(described).toContain('--round');
  });

  it('the workflow guide shows the label', () => {
    expect(readRepoFile('docs/workflow.md')).toMatch(/\[from [A-Z][^\]]*, after [^\]]*R\d+\]/);
  });

  it('the writer reference names rounds slice first only', () => {
    expect(reference).toMatch(/\bS\d+ R\d+\b/);
    expect(reference).toMatch(/\bwhole R\d+\b/);
    expect(reference).not.toMatch(/`R\d+ (?:S\d+|whole)`/);
  });
});

describe('glossary', () => {
  it('defines the origin label, the same in both copies', () => {
    const entry = step(readContent('prompts/glossary.md'), /^- \*\*origin label\*\*/);
    expect(entry).toMatch(/^- \*\*origin label\*\*.*\w{3,}/);
    expect(readRepoFile('GLOSSARY.md')).toContain(entry);
  });
});
