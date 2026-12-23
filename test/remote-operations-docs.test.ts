import { describe, expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';

const section = (file: string, heading: string) => readRepoFile(file).split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;

/** Lines that still say loopwright never pushes, with no word on the user asking for it. */
const neverPushes = (file: string) =>
  lines(readRepoFile(file), /never push(es)?\b/i).filter((l) => !/unless|except|on its own|unasked/i.test(l));

const onRequest = [/\bpush|\bremote\b/i, /\b(you|user) asks?\b/i, /approv|\byes\b/i];

describe.each(['README.md', 'docs/workflow.md', 'docs/installation.md'])('%s on the remote', (file) => {
  it('says loopwright writes to it only when the user asks and approves', () => {
    expect(lines(readRepoFile(file), ...onRequest)).not.toEqual([]);
    expect(neverPushes(file)).toEqual([]);
  });
});

describe.each(['README.md', 'docs/workflow.md'])('%s on a dangerous request', (file) => {
  it('says the user has the final say after a warning', () => {
    expect(lines(readRepoFile(file), /final say/i, /warn/i)).not.toEqual([]);
  });
});

describe('docs/installation.md', () => {
  it('lists the file with the instructions', () => {
    expect(readRepoFile('docs/installation.md')).toContain('prompts/remote-operations.md');
  });
});

describe('docs/configuration.md on where commits are made', () => {
  it('names the branch check and the flag for committing on a blocked branch', () => {
    const where = section('docs/configuration.md', 'Where commits are made');
    expect(where).toContain('commit --check');
    expect(where).toContain('--on-blocked-branch');
    expect(neverPushes('docs/configuration.md')).toEqual([]);
  });
});

describe('docs/enforcement.md', () => {
  it('says the rules for pushing are written instructions, not a hook', () => {
    expect(lines(readRepoFile('docs/enforcement.md'), /\bpush/i, /instruction|prompt/i, /hook|code/i)).not.toEqual([]);
    expect(neverPushes('docs/enforcement.md')).toEqual([]);
  });
});

const question = [/\bpush\b/i, /\bPR\b|pull request/i, /\byes\b|approv/i];

describe('the question before a remote operation', () => {
  it('is on the workflow doc stop list', () => {
    const stops = section('docs/workflow.md', 'Where loopwright stops and waits for you');
    expect(lines(stops, /^- /, ...question)).not.toEqual([]);
  });

  it('is on the dogfood checklist', () => {
    expect(lines(readRepoFile('docs/dogfood-checklist.md'), /^- \[ \]/, ...question)).not.toEqual([]);
    expect(neverPushes('docs/dogfood-checklist.md')).toEqual([]);
  });
});
