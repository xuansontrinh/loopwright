import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

describe('plan skill on a return to Plan', () => {
  const step = lines(readSkill('plan'), /returning to Plan|return to Plan/).join('\n');
  const forbidden = step
    .split(/(?<=[.;]) /)
    .filter((s) => /\b(?:never|do not|don't)\b/i.test(s))
    .join(' ');

  it('replaces a changed work item, criterion or decision and adds the new one in work order', () => {
    expect(step).toContain('--replaces');
    for (const kind of [/work item/i, /criteri/i, /decision/i]) expect(step).toMatch(kind);
    expect(step).toMatch(/\bin (?:the |work )?order\b|order of the work/i);
  });

  it('forbids rewriting an entry, typing an order and marking an item todo again', () => {
    expect(forbidden).toMatch(/\b(?:edit|rewrit|reword|overwrit)/i);
    expect(forbidden).toMatch(/\b(?:order|number)/i);
    expect(forbidden).toMatch(/\btodo\b/);
    expect(step).not.toMatch(/goes back to not done/);
  });
});

it('the implementer file says to skip replaced work items', () => {
  expect(lines(readContent('agents/implementer.md'), /replaced/i, /\bitems?\b/i, /\bskip/i)).not.toEqual([]);
});

describe('docs', () => {
  const reference = readRepoFile('docs/enforcement.md');
  const guide = readRepoFile('docs/workflow.md');

  it('show a replaced entry', () => {
    expect(`${reference}\n${guide}`).toMatch(/❌ [^\n]*~~[^~\n]+~~[^\n]*replaced by (?:W|D|AC)\d/);
  });

  it('the task file guide explains the red cross of a replaced entry', () => {
    expect(lines(guide, '❌', /replaced/i)).not.toEqual([]);
  });

  it('the writer reference says which edits are refused on a return to Plan', () => {
    const refusals = lines(reference, /refuse/i, '--replaces', /to Plan/).join('\n');
    for (const part of [/work item/i, /criteri/i, /decision/i, /\bBuild\b/, /\btodo\b/]) expect(refusals).toMatch(part);
  });
});

it('the glossary defines a replaced entry, the same in both copies', () => {
  const [entry, ...more] = lines(readContent('prompts/glossary.md'), /^- \*\*replaced entry\*\*.*\w{3,}/);
  expect(entry, 'glossary entry').toBeDefined();
  expect(more).toEqual([]);
  expect(readRepoFile('GLOSSARY.md')).toContain(entry);
});
