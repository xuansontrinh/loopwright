import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const skill = (name: string) => readFileSync(`${contentRoot()}skills/loopwright-${name}/SKILL.md`, 'utf8');

describe('skill steps that record or change a task file name the writer command', () => {
  it.each(['plan', 'build', 'review', 'test', 'done', 'flow'])(
    '%s never records a decision without the add command',
    (name) => {
      expect(skill(name)).not.toMatch(/as a decision `D<n>/);
      expect(skill(name)).not.toMatch(/(?:as|answers? as) (?:a )?decisions? once the task file exists/);
    },
  );

  it('review names the setting to change when the fix-round cap is raised', () => {
    expect(skill('review')).toMatch(/lw\.mjs" set "fix-round cap" <n>/);
  });

  it('flow drops a stub of any worktree through its absolute path', () => {
    const flow = skill('flow');
    expect(flow).toMatch(/set status dropped --file <stub path>/);
    expect(flow).not.toMatch(/set status dropped --file tasks\/<stub>\.md`/);
    expect(flow).toContain('/.loopwright/');
  });
});
