import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';

describe('blocked checks run on the host without asking', () => {
  it.each(['review', 'build', 'test'])('are only approved commands or narrower forms in the %s skill', (name) => {
    expect(
      lines(readSkill(name), /run only a check command of the task header or a narrower form of one/i),
    ).not.toEqual([]);
  });

  it('are limited the same way in the headless launch guide, which leaves a scout result unrun', () => {
    const guide = readRepoFile('docs/headless-launch.md');
    expect(
      lines(
        guide,
        "run it outside the sandbox only when it is a command on your task file's `checks` line or a narrower form",
        'A check the scout reports as blocked stays unknown: do not run it outside the sandbox',
      ),
    ).not.toEqual([]);
  });
});
