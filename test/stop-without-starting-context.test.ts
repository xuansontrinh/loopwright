import { describe, expect, it } from 'vitest';
import { readContent, readSkill } from './helpers.js';
import { itemsOf } from './skill-text.js';

const TASK_FILE_MISSING = /task file is missing|missing task file/i;

describe('a helper that cannot load its starting context', () => {
  it.each([
    ['implementer', ['agents/implementer.md'], /\bedit/i],
    ['tester', ['agents/tester.md'], /\b(edit|writ)/i],
    ['reviewer', ['agents/reviewer.md', 'prompts/reviewer.md'], /\bverdict\b/i],
  ])('the %s stops before its work and replies with the reason', (_role, files, work) => {
    const rule = files
      .flatMap((f) => itemsOf(readContent(f)))
      .find((i) => TASK_FILE_MISSING.test(i) && /\bstop\b/i.test(i));
    expect(rule, 'a rule to stop').toBeDefined();
    expect(rule).toMatch(/denied|refused/i);
    expect(rule).toMatch(/\bfail/i);
    expect(rule).toMatch(work);
    expect(rule).toMatch(/\breason\b/i);
    expect(rule).toMatch(/\b(reply|replies|answer|final message)\b/i);
  });

  it.each(['build', 'test', 'review'])(
    'makes the %s stage show the user that reason, not start the helper again',
    (name) => {
      const skill = readSkill(name);
      const at = skill.search(
        /(cannot|could not|did not|unable to|failed to|without)\b[^.;\n]{0,40}\bstarting context|starting context[^.;\n]{0,40}\b(cannot|could not|did not|fail)/i,
      );
      expect(at, 'a step for a helper without its starting context').toBeGreaterThan(-1);
      const step = skill.slice(at, at + 500);
      expect(step).toMatch(/\buser\b[^.;\n]{0,80}\b(reason|why)\b|\b(reason|why)\b[^.;\n]{0,80}\buser\b/i);
      expect(step).toMatch(
        /\b(do not|never|not|no|instead of|without)\b[^.;\n]{0,60}\b(again|once more|second|another|restart)/i,
      );
    },
  );
});
