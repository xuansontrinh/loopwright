import { describe, expect, it } from 'vitest';
import { readRepoFile, readSkill } from './helpers.js';

const lineStarting = (text: string, start: string) => {
  const line = text.split('\n').find((l) => l.startsWith(start));
  expect(line, `line starting ${start}`).toBeDefined();
  return line!;
};

describe('review round numbers never restart after a scope change', () => {
  const review = readSkill('review');

  it('review skill takes the round number from every round of the scope, not only those after the last scope change', () => {
    const step = lineStarting(review, '6. ');
    expect(step).not.toMatch(/number of `- R` lines[^.]*after the last `- Scope change:` line/);
    expect(step).toMatch(/fix round/i);
    expect(step).toMatch(/change review/i);
    expect(step).toContain('`- Scope change:`');
  });

  it('review skill does not derive the fix rounds used from the round number alone', () => {
    const blocking = lineStarting(review, '- Any other **Blocking** left → ');
    expect(blocking).not.toContain('Fix rounds used = n − 1');
    expect(blocking).toContain('verdict fail --round <n>');
  });

  it('done skill does not say the next review starts at round 1', () => {
    expect(readSkill('done')).not.toMatch(/(next review|review) (starts|restarts|begins) (at|from|with) round 1/i);
  });

  it('enforcement doc says rounds keep counting up after a scope change instead of restarting', () => {
    const writer = lineStarting(readRepoFile('docs/enforcement.md'), '`lw.mjs add <type>`');
    expect(writer).not.toMatch(/restart after the last scope change/);
    expect(writer).toMatch(/never restart|do not restart|not restart|keep counting|keep their numbering/i);
  });

  it('CLAUDE.md no longer says round ids repeat after a scope change', () => {
    expect(readRepoFile('CLAUDE.md')).not.toContain('round ids repeat per scope and after a scope change');
  });
});
