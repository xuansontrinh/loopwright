import { describe, expect, it } from 'vitest';
import { GOAL, QUESTION, ask, contextTask, expectParts, questionParts } from './context-fixtures.js';
import { finding, lw, saveFindings } from './lw-save-helpers.js';
import { activeTask, precompact } from './precompact-helpers.js';
import { restore } from './restore-helpers.js';

const SAYS_CUT = /does not fit|did not fit|too (long|large|big)|\bcut\b|truncat|\brest\b|not all|over the [^\n]*limit/i;

type Tool = 'claude' | 'codex';

function expectWithinLimit(text: string, tool: Tool): void {
  // https://code.claude.com/docs/en/hooks.md: hook output over 10,000 characters is cut to a short preview.
  // https://learn.chatgpt.com/docs/hooks.md: Codex limits it to about 2,500 tokens, counted here as 4 bytes each.
  expect(tool === 'claude' ? text.length : Buffer.byteLength(text)).toBeLessThanOrEqual(10_000);
}

/** Each of `first` appears, and before the goal and the decisions. */
function expectFirst(text: string, ...first: string[]): void {
  const later = [GOAL[0]!, 'unlabeled-choice'].map((part) => text.indexOf(part)).filter((i) => i !== -1);
  for (const part of first) {
    expect(text).toContain(part);
    for (const i of later) expect(text.indexOf(part)).toBeLessThan(i);
  }
}

const many = Array.from(
  { length: 200 },
  (_, i) => `- D${i + 100} 🙋 [asked] keep the naïve café widget — choice ${i} ${'for every reader '.repeat(6)}`,
);

const TOO_BIG: Record<string, () => string> = {
  'many decisions': () => contextTask('build', { extraDecisions: many }).repo,
  'a very long goal': () =>
    contextTask('build', { goal: `${GOAL[0]}\n${'It must also work offline.\n'.repeat(800)}` }).repo,
  'very long findings': () => {
    const { repo } = contextTask('review');
    saveFindings(
      repo,
      Array.from({ length: 8 }, (_, i) => finding(`src/a.ts:${i}`, `${i}-${'long '.repeat(600)}`)),
    );
    lw(repo, ['stage', 'build']);
    return repo;
  },
};

describe.each(['claude', 'codex'] as const)('context restore after compaction (%s)', (tool) => {
  it('gives the starting context when it fits', () => {
    const { repo } = contextTask('build');
    lw(repo, ['save', 'note'], 'Half done: marker-note\n');
    const text = restore(repo, tool);
    expectParts(
      text,
      [...GOAL, 'second-slice-behavior', 'second-open-item', 'unlabeled-choice', 'second-slice-choice', 'marker-note'],
      ['third-slice-choice', 'rejected-option-text', 'first-done-item'],
    );
    expectWithinLimit(text, tool);
  });

  it('prints the next step before the goal and the decisions', () => {
    const text = restore(contextTask('build').repo, tool);
    expectParts(text, [GOAL[0]!, 'unlabeled-choice']);
    expectFirst(text, 'loopwright-build');
  });

  it('prints an open question before the goal and the decisions', () => {
    const { repo } = contextTask('build');
    lw(repo, ['await-user', 'marker-waiting-reason']);
    const text = restore(repo, tool);
    expectParts(text, [GOAL[0]!, 'unlabeled-choice']);
    expectFirst(text, 'marker-waiting-reason');
  });

  it('counts only lines of the Decisions section as decisions', () => {
    expectParts(restore(contextTask('build').repo, tool), ['unlabeled-choice'], ['copied-line', 'D99']);
  });

  it.each(Object.keys(TOO_BIG))('with %s stays under the limit and names the command for the rest', (name) => {
    const text = restore(TOO_BIG[name]!(), tool);
    expectWithinLimit(text, tool);
    expectFirst(text, 'loopwright-build');
    expect(text).toContain('context main');
    expect(text).toMatch(SAYS_CUT);
  });

  it('keeps an open question first when the context does not fit', () => {
    const repo = TOO_BIG['many decisions']!();
    lw(repo, ['await-user', 'marker-waiting-reason']);
    const text = restore(repo, tool);
    expectWithinLimit(text, tool);
    expectFirst(text, 'marker-waiting-reason');
    expect(text).toContain('context main');
  });
});

describe('context restore of a saved question', () => {
  it('prints it with its options before the goal and the decisions', () => {
    const { repo } = contextTask('build');
    lw(repo, ['await-user', 'marker-waiting-reason']);
    ask(repo, QUESTION);
    expectFirst(restore(repo, 'claude'), ...questionParts(QUESTION));
  });
});

describe('compaction instructions', () => {
  it('point to the starting context instead of re-reading the whole task file', () => {
    const out = precompact(activeTask('build')).stdout;
    expect(out).not.toMatch(/after compaction,? (re-?)?read (the )?(whole )?task file/i);
    expect(out).toContain('context main');
  });
});
