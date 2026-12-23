import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const POINTER = '{{LW_HOME}}/prompts/remote-operations.md';
const FORBIDDEN = /\bnever (push\b|create\b[^.\n]*\bPR\b|file it)/i;
const EXCEPTION = /unless|except|remote-operations\.md|user asks/i;
const section = (skill: string, heading: string) => readSkill(skill).split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;

describe.each(['flow', 'plan', 'test', 'build', 'review', 'done'])('the %s skill', (name) => {
  it('sends a remote operation the user asks for to the shared instructions and forbids none outright', () => {
    const skill = readSkill(name);
    expect(lines(skill, POINTER, /\bask/i)).not.toEqual([]);
    expect(lines(skill, FORBIDDEN).filter((l) => !EXCEPTION.test(l))).toEqual([]);
  });
});

describe('a request after the task is closed', () => {
  it('is covered by the Done skill', () => {
    expect(lines(readSkill('done'), POINTER, /clos/i)).not.toEqual([]);
  });
});

describe.each([
  ['review', 'After a pass'],
  ['done', '4. Commit'],
])('the commit step of the %s skill', (name, heading) => {
  it('says that approving a commit approves nothing else', () => {
    expect(section(name, heading)).toMatch(/approv\w*[^.\n]{0,60}approves nothing else/i);
  });
});

describe('the flow skill Gates list', () => {
  it('names the question before a push, PR or other remote operation', () => {
    expect(lines(section('flow', 'Gates'), /^- /, /\bpush\b/i, /\bPR\b|pull request/i, /\byes\b/i)).not.toEqual([]);
  });
});
