import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

const SKILLS = ['plan', 'build', 'review', 'done', 'flow'];
const LABELS = 'prompts/decision-labels.md';

const step = (skill: string, ...needles: (string | RegExp)[]): string => {
  const found = lines(readSkill(skill), ...needles);
  expect(found, `${skill}: ${needles.join(' + ')}`).toHaveLength(1);
  return found[0]!;
};

describe('how a decision is written', () => {
  it.each(SKILLS)(
    '%s gives or points to the rule: one short sentence with its reasons on lines of their own',
    (name) => {
      const skill = readSkill(name);
      const text = skill.includes(LABELS) ? `${skill}\n${readContent(LABELS)}` : skill;
      expect(lines(text, /one short sentence/i, /whole rule/i, 'reason:')).not.toEqual([]);
    },
  );

  it('Plan names the reason lines where it records an answer', () => {
    expect(step('plan', 'add decision --tag asked --resolves')).toContain('reason:');
  });

  it('the task file template shows a reason under a decision, and the open questions before the decisions', () => {
    const template = /^````markdown\n([\s\S]*?)^````$/m.exec(readSkill('plan'))![1]!;
    expect(template).toMatch(/^- D1 .*\n(?: {2}- .*\n)*? {2}- reason: /m);
    const headings = lines(template, /^## /).map((l) => l.replace(/^## \S+ /, ''));
    expect(headings.slice(0, 3)).toEqual(['Goal', 'Open questions', 'Decisions']);
  });
});

describe('where the review log is read', () => {
  it('no skill has a shell command that reads the task file', () => {
    const reads = /\b(?:grep|sed|awk|cat|head|tail)\b[^`]*<lw>\/<task>/;
    expect(SKILLS.filter((name) => lines(readSkill(name), reads).length)).toEqual([]);
  });

  it.each<[string, string, string]>([
    ['the rounds that count for the fix round', 'Fix round `k`', 'log'],
    ['the siblings of every round', 'take the merged `siblings` of this verdict', 'log sibling'],
    ['the minor findings of every round', 'Not answered →', 'log minor'],
    ['whether the minor findings were answered', 'asked about once in the whole task', 'log answer'],
    ['the picked findings a review checks', '**Picked minor findings.**', 'log answer'],
    ['the picked findings after a new session', 'Its next step names the picked minor findings', 'log answer'],
  ])('Review reads %s through the state tool', (_what, needle, command) => {
    expect(step('review', needle)).toContain(`lw.mjs" ${command}`);
  });

  it('flow counts rounds through the state tool', () => {
    expect(lines(readSkill('flow'), /\brounds?\b/, 'lw.mjs" log')).not.toEqual([]);
  });

  it('Done reads the review log through the state tool when it looks for lessons', () => {
    expect(step('done', 'find durable cross-task knowledge')).toContain('lw.mjs" log');
  });
});

describe('docs on the folder of a task', () => {
  const reference = readRepoFile('docs/enforcement.md');
  const workflow = readRepoFile('docs/workflow.md');
  const docs = `${reference}\n${workflow}`;

  it.each([
    ['decisions.md', /\bdecisions\.md\b/],
    ['the file of a slice', /\bS(?:\d|<\w>)\.md\b/],
    ['task.md', /\btask\.md\b/],
    ['whole-branch.md', /\bwhole-branch\.md\b/],
    ['minor-fixes.md', /\bminor-fixes\.md\b/],
  ])('name %s', (_name, file) => {
    expect(docs).toMatch(file);
  });

  it('tell a reader of the task file that a folder next to it holds the rest', () => {
    const section = workflow.split(/^## /m).find((s) => s.startsWith('Reading the task file'))!;
    expect(lines(section, /\bfolder\b/, /main file|task file/)).not.toEqual([]);
  });

  it('say that finished work moves out when its review passes', () => {
    expect(lines(docs, /\bmoves?\b/, /review(?:s)? pass|pass(?:es|ed|ing)\b[^.]*review/, /folder|\.md\b/)).not.toEqual(
      [],
    );
  });

  it('say that reopened work comes back to the main file', () => {
    const back = /\b(?:back|returns?)\b(?: in| to| into)+ the main file/;
    expect(lines(docs, back, /reopen|go-back|go(?:es)? back|going back/i)).not.toEqual([]);
  });

  it('describe the length warning: its limit, its place and the section it names', () => {
    expect(lines(docs, /\b250\b/, /Now line/, /section/)).not.toEqual([]);
  });

  it('describe the log command and every part it prints', () => {
    const log = lines(reference, 'lw.mjs log').join('\n');
    for (const part of ['rounds', 'minor', 'sibling', 'answer']) expect(log).toMatch(new RegExp(`\\b${part}\\b`));
  });
});
