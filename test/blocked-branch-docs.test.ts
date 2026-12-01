import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const doc = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const section = (text: string, heading: string) => text.split(heading)[1]!.split('\n## ')[0]!;
const flow = readFileSync(`${contentRoot()}skills/loopwright-flow/SKILL.md`, 'utf8');
const branchLines = (text: string) => text.split('\n').filter((l) => /(new|working) branch/i.test(l));

describe.each([
  ['the flow skill Gates list', section(flow, '## Gates: stop and wait for the user')],
  ['the workflow doc stop list', section(doc('docs/workflow.md'), '## Where loopwright stops and waits for you')],
  [
    'the dogfood checklist',
    doc('docs/dogfood-checklist.md')
      .split('\n')
      .filter((l) => l.startsWith('- [ ]'))
      .join('\n'),
  ],
])('%s', (_name, text) => {
  it('names the new-branch question', () => {
    expect(branchLines(text).some((l) => /skip/i.test(l))).toBe(true);
  });
});

describe('the benchmark answer sheet', () => {
  it('answers the new-branch question with skip', () => {
    const rows = doc('docs/benchmarking.md')
      .split('\n')
      .filter((l) => l.startsWith('|'));
    expect(rows.some((l) => /branch/i.test(l) && /\bskip\b/i.test(l))).toBe(true);
  });
});

describe('docs/configuration.md', () => {
  const text = doc('docs/configuration.md');

  it('documents protectedBranches and which branches are blocked', () => {
    expect(text).toContain('protectedBranches');
    for (const part of [/\bmain\b/, /\bmaster\b/, /origin\/HEAD/, /GitHub/, /detached/i, /ruleset/i]) {
      expect(text).toMatch(part);
    }
  });
});

describe('docs that link to the blocked-branch rule', () => {
  it.each(['README.md', 'docs/enforcement.md'])(
    '%s says commits happen on a working branch and links the configuration doc',
    (file) => {
      const text = doc(file);
      expect(text).toMatch(/working branch/i);
      expect(text).toContain('configuration.md');
    },
  );
});

describe('no other file lists the blocked branches', () => {
  const files = [
    'README.md',
    ...readdirSync(new URL('../docs/', import.meta.url))
      .filter((f) => f.endsWith('.md') && f !== 'configuration.md')
      .map((f) => `docs/${f}`),
  ];

  it.each(files)('%s', (file) => {
    const lines = doc(file)
      .split('\n')
      .filter((l) => /\bmaster\b/.test(l) && /blocked|protected|working branch|commit/i.test(l));
    expect(lines).toEqual([]);
  });
});
