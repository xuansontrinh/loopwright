import { describe, expect, it } from 'vitest';
import { listContent } from '../src/core/content.js';
import { readContent } from './helpers.js';

describe('instructions to move a work item to another slice', () => {
  it('redirect stdin from /dev/null in every shipped file, so the call never waits on an open stdin', () => {
    const moves = listContent('')
      .filter((file) => file.endsWith('.md'))
      .flatMap((file) =>
        [...readContent(file).matchAll(/edit W<n> --slice [^`]*/g)].map((m) => ({ file, command: m[0] })),
      );
    expect(moves.map((m) => m.file)).toEqual(
      expect.arrayContaining(['agents/implementer.md', 'skills/loopwright-plan/SKILL.md']),
    );
    expect(moves.filter((m) => !m.command.endsWith('</dev/null'))).toEqual([]);
  });
});
