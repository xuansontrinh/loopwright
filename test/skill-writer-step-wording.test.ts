import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

describe('skill steps that record or change a task file name the writer command', () => {
  it.each(['plan', 'build', 'review', 'test', 'done', 'flow'])(
    '%s never records a decision without the add command',
    (name) => {
      expect(readSkill(name)).not.toMatch(/as a decision `D<n>/);
      expect(readSkill(name)).not.toMatch(/(?:as|answers? as) (?:a )?decisions? once the task file exists/);
    },
  );

  it('review names the setting to change when the fix-round cap is raised', () => {
    expect(readSkill('review')).toMatch(/lw\.mjs" set "fix-round cap" <n>/);
  });

  it('flow drops a stub of any worktree through its absolute path', () => {
    const flow = readSkill('flow');
    expect(flow).toMatch(/set status dropped --file <stub path>/);
    expect(flow).not.toMatch(/set status dropped --file tasks\/<stub>\.md`/);
    expect(flow).toContain('/.loopwright/');
  });
});
