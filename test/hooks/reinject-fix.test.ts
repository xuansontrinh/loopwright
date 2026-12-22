import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';
import { restore } from './restore-helpers.js';
import { readSkill } from '../helpers.js';

const { CODEX_REVIEW_WAIT } = await import(pathToFileURL(resolve(__dirname, '../../content/hooks/lib.mjs')).href);
const RULES = resolve(__dirname, '../../content/prompts/user-messages.md');
const TASK = 'tasks/2026-11-08-x.md';
const ROOT_CAUSE = 'src/parse.ts:42 - the trailing comma is dropped before the split';

function task(opts: { kind?: string; rootCause?: string[]; decisions?: number }): string {
  const header = opts.kind ? `kind: ${opts.kind}\n` : '';
  const decisions = Array.from({ length: opts.decisions ?? 2 }, (_, i) => `- D${i + 1}: decision number ${i + 1}`);
  const root = opts.rootCause ? `\n## Root cause\n\n${opts.rootCause.join('\n')}\n` : '';
  return `# Title\n\n${header}status: active\n\n## Goal\n\nShip the widget.\n${root}\n## Decisions\n\n${decisions.join('\n')}\n\nOther line.\n`;
}

function setup(content: string, stage = 'build'): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright', TASK), content);
  runLw(repo, ['start', TASK]);
  runLw(repo, ['stage', 'test']);
  if (stage !== 'test') runLw(repo, ['stage', stage]);
  return repo;
}

describe('reinject-context for fix tasks', () => {
  it('restores the fix kind and the root cause line after compaction', () => {
    const repo = setup(task({ kind: 'fix', rootCause: [ROOT_CAUSE] }));
    const text = restore(repo);
    expect(text).toContain('kind: fix');
    expect(text).toContain(ROOT_CAUSE);
    expect(text).toContain('Ship the widget.');
    expect(text).toContain('Stage: build');
    expect(text).toContain('- D1: decision number 1');
  });

  it('restores them for codex output too', () => {
    const repo = setup(task({ kind: 'fix', rootCause: [ROOT_CAUSE] }));
    const text = restore(repo, 'codex');
    expect(text).toContain('kind: fix');
    expect(text).toContain(ROOT_CAUSE);
  });

  it('still restores the fix kind when no root cause is written yet', () => {
    const repo = setup(task({ kind: 'fix' }), 'test');
    const text = restore(repo);
    expect(text).toContain('kind: fix');
    expect(text).toContain('Stage: test');
  });

  it('keeps the fix kind and root cause when waiting on the user', () => {
    const repo = setup(task({ kind: 'fix', rootCause: [ROOT_CAUSE] }));
    runLw(repo, ['await-user', 'sibling gate']);
    const text = restore(repo);
    expect(text).toContain('kind: fix');
    expect(text).toContain(ROOT_CAUSE);
    expect(text).toContain('Waiting on the user: sibling gate');
  });

  it('tells the main thread to resume on the completion notice while a background Codex review runs', () => {
    const repo = setup(task({}), 'review');
    runLw(repo, ['await-user', CODEX_REVIEW_WAIT]);
    const text = restore(repo);
    expect(text).toContain('no user answer is pending');
    expect(text).toContain('completion notice');
    expect(text).toContain('background task output');
    expect(text).toMatch(/completion notice arrives \(run lw\.mjs resume\)/);
    expect(text).not.toContain('Waiting on the user');
  });

  it('gives the Review skill the same wait reason the context restore recognizes', () => {
    const skill = readSkill('review');
    expect(skill).toContain(`lw.mjs" await-user "${CODEX_REVIEW_WAIT}"`);
  });

  it('stays within the hook size limit and keeps kind, root cause and next step with many decisions', () => {
    const repo = setup(task({ kind: 'fix', rootCause: [ROOT_CAUSE], decisions: 600 }));
    const text = restore(repo);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(10_000);
    expect(text).toContain('kind: fix');
    expect(text).toContain(ROOT_CAUSE);
    expect(text).toContain('Continue /loopwright-build; locked tests must not be edited.');
  });

  it('stays within the hook size limit with a long root cause section', () => {
    const long = [ROOT_CAUSE, ...Array.from({ length: 1000 }, (_, i) => `detail line ${i}`)];
    const repo = setup(task({ kind: 'fix', rootCause: long, decisions: 10 }));
    const text = restore(repo);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(10_000);
    expect(text).toContain('kind: fix');
    expect(text).toContain(ROOT_CAUSE);
  });
});

describe('reinject-context for feature tasks', () => {
  const expected = (...settings: string[]) =>
    [
      `loopwright: active task ${TASK}`,
      'Stage: build',
      'Continue /loopwright-build; locked tests must not be edited.',
      '',
      '## Settings',
      '',
      ...settings,
      'status: active',
      '',
      '## Goal',
      '',
      'Ship the widget.',
      '',
      '## Decisions',
      '',
      '- D1: decision number 1',
      '- D2: decision number 2',
      '',
      `Write every message to the user by ${RULES}; read it again before your next one.`,
    ].join('\n');

  it('prints the plain task summary without a kind header', () => {
    const repo = setup(task({}));
    expect(restore(repo).trim()).toBe(expected());
  });

  it('prints the plain task summary with kind feature', () => {
    const repo = setup(task({ kind: 'feature' }));
    expect(restore(repo).trim()).toBe(expected('kind: feature'));
  });

  it('does not restore a root cause section for a feature task', () => {
    const repo = setup(task({ kind: 'feature', rootCause: [ROOT_CAUSE] }));
    const text = restore(repo);
    expect(text).not.toContain(ROOT_CAUSE);
    expect(text).not.toContain('kind: fix');
  });
});
