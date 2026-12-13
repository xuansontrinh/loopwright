import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('test skill pointer for a criterion of the wrong kind', () => {
  it('names edit with --tag', () => {
    const skill = readFileSync('content/skills/loopwright-test/SKILL.md', 'utf8');
    expect(skill).toContain('edit AC<n> --tag <kind>');
  });
});
