import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const read = (rel: string) => readFileSync(contentRoot() + rel, 'utf8');
const doc = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');
const lines = (text: string, ...needles: (string | RegExp)[]) =>
  text.split('\n').filter((l) => needles.every((n) => (typeof n === 'string' ? l.includes(n) : n.test(l))));

describe('build skill fix round', () => {
  const build = read('skills/loopwright-build/SKILL.md');

  it('adds one work item per finding or deviation before spawning the implementer', () => {
    const step = lines(build, 'add work-item', /fix round/i, /finding/i);
    expect(step).not.toEqual([]);
    expect(step.join('\n')).toMatch(/one work item per finding|each finding/i);
    expect(step.join('\n')).toContain('Deviation:');
    expect(step.join('\n')).toMatch(/R<n>/);
    expect(step.join('\n')).toMatch(/before (you )?spawn/i);
  });

  it('puts a slice fix under its slice and a whole-branch fix under --slice whole', () => {
    const step = lines(build, 'add work-item', /fix round/i).join('\n');
    expect(step).toContain('--slice S<n>');
    expect(step).toContain('--slice whole');
  });

  it('names the new work items in the implementer prompt next to the findings', () => {
    expect(lines(build, /fix round/i, /prompt|findings to fix/i, /work items/i)).not.toEqual([]);
  });
});

describe('implementer file', () => {
  const implementer = read('agents/implementer.md');

  it('no longer says a fix round fix is added by the implementer', () => {
    expect(implementer).not.toContain("also for a fix round's fix");
  });

  it('says Build already added one work item per finding on a fix round, and the implementer marks each done', () => {
    expect(lines(implementer, /fix round/i, /already added/i, /one work item per finding/i)).not.toEqual([]);
    expect(lines(implementer, /fix round/i, 'mark', /done/)).not.toEqual([]);
  });
});

describe('docs and plan template', () => {
  it('the writer reference names --slice whole', () => {
    expect(doc('docs/enforcement.md')).toContain('--slice whole');
  });

  it('the workflow doc says each finding a fix round fixes shows as a work item', () => {
    expect(lines(doc('docs/workflow.md'), /fix round/i, /finding/i, /work item/i)).not.toEqual([]);
  });

  it('the plan template says a large task work items sit under slices or the Whole branch line', () => {
    const plan = read('skills/loopwright-plan/SKILL.md');
    expect(lines(plan.slice(plan.indexOf('## Task file')), 'Whole branch', /work item/i)).not.toEqual([]);
  });
});
