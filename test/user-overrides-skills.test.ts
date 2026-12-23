import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const POINTER = '{{LW_HOME}}/prompts/user-overrides.md';
const ASKED = /\b(user asks|asks for|insists?)\b/i;
const EXCEPTION = /\b(unless|except|user asks|insists?|overr\w+)\b/i;
const section = (skill: string, heading: string) => readSkill(skill).split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;

describe.each(['build', 'done', 'explore', 'fix', 'flow', 'park', 'plan', 'review', 'test'])('the %s skill', (name) => {
  it('sends a user who insists to the shared override instructions', () => {
    expect(lines(readSkill(name), POINTER, /\b(ask|insist)/i)).not.toEqual([]);
  });
});

describe.each([
  ['review', 'After a pass'],
  ['done', '4. Commit'],
])('a failed commit in the %s skill', (name, heading) => {
  it('can skip hooks for a user who asks, while the question lists only the safe choices', () => {
    const step = section(name, heading);
    expect(lines(step, '--skip-hooks', ASKED)).not.toEqual([]);
    const question = /ask: retry\b[^;]*commit it yourself[^;.]*/.exec(step)?.[0];
    expect(question).toBeDefined();
    expect(question).not.toMatch(/skip-hooks|no-verify|skip (the |git )?hooks/i);
    expect(lines(step, /never skip hooks/i).filter((l) => !EXCEPTION.test(l))).toEqual([]);
  });
});

describe('a locked test edit in the build skill', () => {
  it('can be approved for a user who asks, then locked again', () => {
    expect(lines(readSkill('build'), 'approve-edit', ASKED, /\bresume\b/, /\block\b/i)).not.toEqual([]);
  });

  it('is no longer forbidden outright', () => {
    expect(lines(readSkill('build'), /never edit locked tests/i).filter((l) => !EXCEPTION.test(l))).toEqual([]);
  });
});

describe('the flow skill Gates list', () => {
  it('names the warning and yes for something a rule refuses', () => {
    expect(lines(section('flow', 'Gates'), /^- /, /insist|overr/i, /warn/i)).not.toEqual([]);
  });
});
