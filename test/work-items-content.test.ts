import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const read = (rel: string) => readFileSync(contentRoot() + rel, 'utf8');
const doc = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');
const lines = (text: string, ...needles: (string | RegExp)[]) =>
  text.split('\n').filter((l) => needles.every((n) => (typeof n === 'string' ? l.includes(n) : n.test(l))));
const between = (text: string, from: string, to: string) => {
  const start = text.indexOf(from);
  expect(start, `${from} in the text`).toBeGreaterThanOrEqual(0);
  const end = text.indexOf(to, start);
  return text.slice(start, end === -1 ? undefined : end);
};

describe('plan skill', () => {
  const plan = read('skills/loopwright-plan/SKILL.md');
  const template = plan.slice(plan.indexOf('## Task file'));

  it('template puts the Work items section between the criteria and the slices, with a flat item', () => {
    const at = (heading: string) => template.indexOf(heading);
    expect(at('## 🛠️ Work items')).toBeGreaterThan(at('## 🧪 Acceptance criteria'));
    expect(at('## 🛠️ Work items')).toBeLessThan(at('## 🧩 Slices'));
    expect(template).toMatch(/^- W1 ⬜ /m);
  });

  it('template shows work items nested under a slice line', () => {
    expect(template).toMatch(/^- S\d+ ⬜ \[todo\].*\n {2}- W\d+ ⬜ /m);
  });

  it('proposal writes each work item with add work-item, under its slice for a large task, and shows them', () => {
    const proposal = between(plan, '## 6. Proposal', '## 7. Confirm');
    expect(proposal).toContain('add work-item');
    expect(proposal).toContain('--slice');
    expect(proposal).toMatch(/work items/i);
  });

  it('a go back to Plan sets the work items it changes back with mark todo', () => {
    const goBack = lines(plan, 'mark W<n> todo');
    expect(goBack.length).toBeGreaterThan(0);
    expect(goBack.join('\n')).toMatch(/reopen|go(es)? back|return/i);
  });
});

describe('build skill and implementer file', () => {
  const build = read('skills/loopwright-build/SKILL.md');
  const implementer = read('agents/implementer.md');

  it('the build skill says an implementer marks each finished work item done with mark', () => {
    expect(lines(build, 'mark W<n> done', /work item/i)).not.toEqual([]);
  });

  it('the implementer file says to mark each finished work item done with mark', () => {
    expect(lines(implementer, 'mark W<n> done', /work item/i)).not.toEqual([]);
  });

  it.each([
    ['build skill', build],
    ['implementer file', implementer],
  ])('the %s says the implementer may add, split, reword or move work items', (_, text) => {
    expect(lines(text, /work item/i, /split/i, /reword/i, /\bmove\b/)).not.toEqual([]);
  });

  it.each([
    ['build skill', build],
    ['implementer file', implementer],
  ])('the %s says skipping a work item is a deviation', (_, text) => {
    expect(lines(text, /work item/i, /skip/i, /deviation/i)).not.toEqual([]);
  });

  it('a deviation the user wants fixed gets its own work item, named in the implementer prompt', () => {
    const step = lines(build, /wants it fixed/);
    expect(step).toHaveLength(1);
    expect(step[0]).toMatch(/add a work item for the deviation/);
    expect(step[0]).toContain('Deviation:');
    expect(step[0]).toMatch(/new work item's id named in the prompt/);
  });

  it('the implementer report lists the work items it added, split or reworded', () => {
    const report = implementer.slice(implementer.indexOf('## Report'));
    expect(report).toMatch(/work items/i);
  });
});

describe('glossary and docs', () => {
  const glossary = read('prompts/glossary.md');

  it('the glossary defines the work item term', () => {
    expect(glossary).toMatch(/^- \*\*work item\*\*/m);
  });

  it('the task id entry names W', () => {
    expect(lines(glossary, '**task id**')[0]).toMatch(/\bW\d/);
  });

  it('the task file guide explains work items and their icons', () => {
    const guide = between(doc('docs/workflow.md'), '## Reading the task file', '\n## What the hooks do');
    expect(lines(guide, /work item/i, '⬜')).not.toEqual([]);
    expect(lines(guide, /work item/i, '✅')).not.toEqual([]);
  });
});
