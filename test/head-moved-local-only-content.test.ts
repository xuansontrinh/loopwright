import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

describe.each(['build', 'review'])('loopwright-%s on a moved branch with local-only commits', (name) => {
  const skill = readSkill(name);

  it('reads the both-kinds decision from headMoved.localOnly, not from the commit subjects', () => {
    expect(skill).toMatch(
      /headMoved\.localOnly[^\n]*both kinds[^\n]*'pulled' answer takes the keep-base path[^\n]*Never judge this from the commit subjects/,
    );
  });
});
