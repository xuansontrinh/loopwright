import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

describe.each(['build', 'review'])('loopwright-%s on a branch holding both kinds of commits', (name) => {
  const skill = readSkill(name);

  it('adds --pulled to keep-base so the changed locked tests reach pulledLocks', () => {
    expect(skill).toMatch(/Both kinds: add `--pulled` to that command[^\n]*`pulledLocks`/);
  });
});
