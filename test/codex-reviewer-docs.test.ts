import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const doc = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const section = (text: string, heading: string) => text.split(heading)[1]!.split('\n## ')[0]!;
const flow = readFileSync(`${contentRoot()}skills/loopwright-flow/SKILL.md`, 'utf8');

describe('crossAgentReview codex in the docs', () => {
  it('explains Codex reviewing instead of Claude, with Claude as fallback and codex as the default', () => {
    const lines = doc('docs/configuration.md')
      .split('\n')
      .filter((l) => /crossAgentReview/.test(l) || /Codex/.test(l));
    const text = lines.join('\n');
    expect(text).toMatch(/instead of/i);
    expect(text).toMatch(/fall ?back/i);
    expect(text).toMatch(/default[^\n]*codex|codex[^\n]*default/i);
  });

  it('does not describe codex as a second reviewer next to Claude on Claude Code any more', () => {
    expect(doc('docs/configuration.md')).not.toMatch(/both (verdicts )?must pass/i);
  });
});

describe('where Codex reviews in the docs', () => {
  const codexLines = doc('docs/configuration.md')
    .split('\n')
    .filter((l) => /Codex/.test(l))
    .join('\n');

  it('says Codex reviews in the same worktree', () => {
    expect(codexLines).toMatch(/same worktree/i);
  });

  it('says a review where Codex changed files is dropped and Claude reviews that pass instead', () => {
    const changed = codexLines
      .split('\n')
      .filter((l) => /changed/i.test(l) && /files?/i.test(l))
      .join('\n');
    expect(changed).toMatch(/drop|discard/i);
    expect(changed).toMatch(/Claude/);
  });

  it.each([
    ['docs/configuration.md', doc('docs/configuration.md')],
    ['docs/workflow.md', doc('docs/workflow.md')],
    ['docs/enforcement.md', doc('docs/enforcement.md')],
    ['docs/dogfood-checklist.md', doc('docs/dogfood-checklist.md')],
    ['README.md', doc('README.md')],
    ['the flow skill', flow],
  ])('%s mentions no throwaway copy and no codexReviewSetup', (_name, text) => {
    expect(text).not.toMatch(/throwaway copy|codexReviewSetup/i);
  });
});

describe('Codex reviewer model in the docs', () => {
  const lines = doc('docs/configuration.md')
    .split('\n')
    .filter((l) => /astra/i.test(l));

  it('names gpt-6.2-astra as the default model', () => {
    expect(lines.some((l) => /gpt-6\.2-astra/.test(l) && /default/i.test(l))).toBe(true);
  });

  it('explains the fallback to another astra model and then to the Claude reviewer', () => {
    const text = lines.join('\n');
    expect(text).toMatch(/another astra|other astra|newest astra|astra model/i);
    expect(text).toMatch(/fall ?back|falls? to|instead/i);
    expect(text).toMatch(/Claude/);
  });
});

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
  it('has no keep-or-undo question about files Codex changed', () => {
    expect(text).not.toMatch(/keep[- ]or[- ]undo|undo[^\n]*keep|keep[^\n]*undo/i);
  });
});
