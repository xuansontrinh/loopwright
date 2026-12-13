import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const enforcement = readFileSync(new URL('../docs/enforcement.md', import.meta.url), 'utf8');
const plan = readFileSync(`${contentRoot()}skills/loopwright-plan/SKILL.md`, 'utf8');
const review = readFileSync(`${contentRoot()}skills/loopwright-review/SKILL.md`, 'utf8');

const editReference = enforcement
  .split('\n')
  .filter((l) => l.includes('`lw.mjs edit <id>`'))
  .join('\n');

describe('editing decisions, assumptions and findings', () => {
  it('the writer reference describes --tag on decisions and assumptions', () => {
    expect(editReference).toMatch(/--tag[^.]*decision|decision[^.]*--tag/);
    expect(editReference).toContain('asked, batch-confirmed, overridden');
  });

  it('the writer reference describes --sub-lines', () => {
    expect(editReference).toContain('--sub-lines');
  });

  it('the writer reference describes moving a finding with --round and --from', () => {
    expect(editReference).toContain('--round');
    expect(editReference).toContain('--from');
  });

  it('the plan skill points to the tag and sub-line edits', () => {
    const line = plan.split('\n').find((l) => l.includes('`edit <id>`'))!;
    expect(line).toContain('--tag');
    expect(line).toContain('--sub-lines');
  });

  it('the review skill points to moving a finding and fixing the quotes of a renumbered one', () => {
    const line = review.split('\n').find((l) => l.includes('edit U<k>'))!;
    expect(line).toContain('--round');
    expect(line).toContain('edit W<n>');
  });
});
