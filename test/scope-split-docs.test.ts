import { describe, expect, it } from 'vitest';
import { readRepoFile, readSkill } from './helpers.js';

const lineWith = (body: string, needle: RegExp) => body.split('\n').find((l) => needle.test(l)) ?? '';
const QUESTION = /keep[- ]or[- ]stub|keep it in this task or save it as a stub/i;

describe('the keep-or-stub question is a named gate', () => {
  it('is in the flow skill gates list', () => {
    const body = readSkill('flow');
    const gates = body.slice(body.indexOf('## Gates'));
    expect(lineWith(gates, QUESTION)).not.toBe('');
  });

  it('is in the workflow stop list', () => {
    const body = readRepoFile('docs/workflow.md');
    const list = body.slice(body.indexOf('## Where loopwright stops and waits for you'));
    expect(lineWith(list.split('\n## ')[0], QUESTION)).not.toBe('');
  });

  it('has a dogfood checklist check', () => {
    expect(lineWith(readRepoFile('docs/dogfood-checklist.md'), QUESTION)).toMatch(/^- \[ \]/);
  });

  it('is answered "keep it in this task" in the benchmark answer sheet', () => {
    const line = lineWith(readRepoFile('docs/benchmarking.md'), /^\|[^|]*(keep|stub)[^|]*\|/i);
    expect(line).toMatch(/keep it in this task/i);
  });
});

describe('the keep-or-stub question is described for readers', () => {
  it('is mentioned in the README Plan line', () => {
    expect(lineWith(readRepoFile('README.md'), /^- \*\*Plan\*\*/)).toMatch(/stub/i);
  });

  it('is explained in Plan, step by step', () => {
    const body = readRepoFile('docs/workflow.md');
    const start = body.indexOf('## Plan, step by step');
    const text = body.slice(start).split('\n## ')[0];
    expect(text).toMatch(/stub/i);
    expect(text).toMatch(/beyond the goal/i);
  });
});
