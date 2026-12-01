import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const doc = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const section = (text: string, heading: string) => text.split(heading)[1]!.split('\n## ')[0]!;
const flow = readFileSync(`${contentRoot()}skills/loopwright-flow/SKILL.md`, 'utf8');

/** A line that offers a commit: the "commit message" gate does not count, nor a line that says nothing is committed. */
const commitLines = (text: string) =>
  text
    .split('\n')
    .filter((l) => /\bcommit\b/i.test(l.replace(/commit message/gi, '')) && !/(not|never) commit/i.test(l));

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
  it('names the slice commit question', () => {
    expect(commitLines(text).some((l) => /slice/i.test(l))).toBe(true);
  });

  it('names the commit question at Done', () => {
    expect(commitLines(text).some((l) => /\bdone\b/i.test(l))).toBe(true);
  });
});

describe('the benchmark answer sheet', () => {
  const rows = doc('docs/benchmarking.md')
    .split('\n')
    .filter((l) => l.startsWith('|'));

  it('answers the Done row by declining the commit', () => {
    const done = rows.filter((l) => /^\|\s*Done/.test(l) && /commit/i.test(l));
    expect(done.some((l) => /decline[^|]{0,40}commit/i.test(l))).toBe(true);
    expect(done.some((l) => /do not commit/i.test(l))).toBe(false);
  });
});

describe('no document says loopwright never commits', () => {
  const never = /never commits|(does|do|will) not commit|doesn't commit|nothing is committed|you commit\b/i;

  it.each([
    ['README.md', doc('README.md')],
    ['docs/workflow.md', doc('docs/workflow.md')],
    ['docs/installation.md', doc('docs/installation.md')],
    ['docs/dogfood-checklist.md', doc('docs/dogfood-checklist.md')],
    ['the flow skill', flow],
  ])('%s', (_name, text) => {
    expect(text).not.toMatch(never);
  });
});
