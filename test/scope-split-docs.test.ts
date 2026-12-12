import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const doc = (rel: string) => readFileSync(join(repoRoot, rel), 'utf8');
const lineWith = (body: string, needle: RegExp) => body.split('\n').find((l) => needle.test(l)) ?? '';
const QUESTION = /keep[- ]or[- ]stub|keep it in this task or save it as a stub/i;

describe('the keep-or-stub question is a named gate', () => {
  it('is in the flow skill gates list', () => {
    const body = readFileSync(contentRoot() + 'skills/loopwright-flow/SKILL.md', 'utf8');
    const gates = body.slice(body.indexOf('## Gates'));
    expect(lineWith(gates, QUESTION)).not.toBe('');
  });

  it('is in the workflow stop list', () => {
    const body = doc('docs/workflow.md');
    const list = body.slice(body.indexOf('## Where loopwright stops and waits for you'));
    expect(lineWith(list.split('\n## ')[0], QUESTION)).not.toBe('');
  });

  it('has a dogfood checklist check', () => {
    expect(lineWith(doc('docs/dogfood-checklist.md'), QUESTION)).toMatch(/^- \[ \]/);
  });

  it('is answered "keep it in this task" in the benchmark answer sheet', () => {
    const line = lineWith(doc('docs/benchmarking.md'), /^\|[^|]*(keep|stub)[^|]*\|/i);
    expect(line).toMatch(/keep it in this task/i);
  });
});

describe('the keep-or-stub question is described for readers', () => {
  it('is mentioned in the README Plan line', () => {
    expect(lineWith(doc('README.md'), /^- \*\*Plan\*\*/)).toMatch(/stub/i);
  });

  it('is explained in Plan, step by step', () => {
    const body = doc('docs/workflow.md');
    const start = body.indexOf('## Plan, step by step');
    const text = body.slice(start).split('\n## ')[0];
    expect(text).toMatch(/stub/i);
    expect(text).toMatch(/beyond the goal/i);
  });
});
