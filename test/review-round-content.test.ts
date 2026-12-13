import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

describe.each(['build', 'review'])('loopwright-%s on a moved branch with an earlier kept answer', (name) => {
  const skill = readSkill(name);

  it('treats a pulled answer as the keep-base path with the both-kinds notice', () => {
    expect(skill).toMatch(/headMoved\.keptEarlier[^\n]*both kinds[^\n]*'pulled' answer takes the keep-base path/);
  });
});

describe('loopwright-test with pulledLocks', () => {
  it('leaves the slice markers alone', () => {
    expect(readSkill('test')).toMatch(/`pulledLocks`: leave the slice markers alone/);
  });
});
