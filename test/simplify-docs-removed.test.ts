import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const doc = (rel: string) => readFileSync(join(repoRoot, rel), 'utf8');
const SIMPLIFY = /simplif/i;

describe('docs without the Simplify step', () => {
  it.each([
    'README.md',
    'docs/workflow.md',
    'docs/configuration.md',
    'docs/enforcement.md',
    'docs/installation.md',
    'docs/dogfood-checklist.md',
    'GLOSSARY.md',
    'content/prompts/glossary.md',
  ])('%s does not mention Simplify', (file) => {
    expect(doc(file)).not.toMatch(SIMPLIFY);
  });

  it('the benchmarking answer sheet has no Simplify row', () => {
    const text = doc('docs/benchmarking.md');
    const start = text.indexOf('## Answer sheet');
    expect(start).toBeGreaterThan(-1);
    const sheet = text.slice(start, text.indexOf('\n## ', start + 1));
    expect(sheet).not.toMatch(SIMPLIFY);
  });

  it('benchmarking reports the Simplify measurement and the decision to remove it', () => {
    const text = doc('docs/benchmarking.md');
    const parts = text.split(/^(?=#{2,3} )/m);
    const section = parts.find((p) => /^#{2,3} .*Simplify/.test(p)) ?? '';
    expect(section).toMatch(/12 tasks/);
    expect(section).toMatch(/16 .*cuts?/i);
    expect(section).toMatch(/declined/i);
    expect(section).toMatch(/\$0\.55/);
    expect(section).toMatch(/remov/i);
    expect(section).toMatch(/counted/i);
  });
});
