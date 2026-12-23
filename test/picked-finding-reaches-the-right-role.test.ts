import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';

const INSIDE_GOES_TO_THE_TESTER =
  /inside a locked test[^.;]{0,100}\btester\b|\btester\b[^.;]{0,100}inside a locked test/i;

describe('who gets a picked minor finding', () => {
  it('is the implementer outside locked tests and the tester inside one, in the protection docs', () => {
    const line = lines(readRepoFile('docs/enforcement.md'), /^A finding logged as dismissed/)[0]!;
    expect(line).toMatch(
      /outside (a )?locked tests?[^.;]{0,80}\bimplementer\b|\bimplementer\b[^.;]{0,80}outside (a )?locked tests?/i,
    );
    expect(line).toMatch(INSIDE_GOES_TO_THE_TESTER);
    expect(line).toMatch(/\breason\b/);
  });

  it('has a work item in Build only when it is outside locked tests', () => {
    const bullet = lines(readSkill('build'), /^\s*- Minor findings the user picked in Review/)[0]!;
    expect(bullet).toMatch(
      /per (picked )?finding outside (a )?locked tests?|outside locked tests?[^.;)]{0,80}work item/i,
    );
    expect(bullet).toMatch(INSIDE_GOES_TO_THE_TESTER);
  });
});

describe('a new session that goes on with picked minor findings', () => {
  const setup = readSkill('review').split('\n## Setup')[1]!.split('\n## Passes')[0]!;
  const step = () => {
    const found = lines(setup, /picked/i, 'Outcome')[0];
    expect(found, 'a Setup step that leads to the "Picked" bullets of Outcome').toBeDefined();
    return found!;
  };

  it('goes straight to the "Picked" bullets of Outcome', () => {
    expect(step()).toContain('"Picked');
  });

  it('runs no review pass and no `stage review` before the go-back', () => {
    expect(step()).toMatch(/\b(no|not|never|without|skip)\b[^.;]{0,60}(review pass|Passes)/i);
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,80}stage review/i);
    expect(step()).toMatch(/go-back|go back|reopen/i);
  });
});
