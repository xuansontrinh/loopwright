import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

describe('test skill pointer for a criterion of the wrong kind', () => {
  it('names edit with --tag', () => {
    const skill = readSkill('test');
    expect(skill).toContain('edit AC<n> --tag <kind>');
  });
});
