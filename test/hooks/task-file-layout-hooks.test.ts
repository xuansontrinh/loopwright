import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, isolatedEnv } from './helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';

const RESTORE = resolve(__dirname, '../../content/hooks/reinject-context.mjs');
const QUESTIONS = resolve(__dirname, '../../content/hooks/plain-questions.mjs');

const body = `## 🎯 Goal

Ship the widget in one piece.

## ⚖️ Decisions

- D1 🙋 [asked] choose the first option
  - rejected: the second option, because it is slower
- D2 ☑️ [batch-confirmed] keep the defaults

## 🧪 Acceptance criteria

- AC1 the widget ships
  - interface: src/widget.ts
  - test: test/widget.test.ts
`;

function hook(script: string, repo: string, input: object): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync('node', [script, '--tool', 'claude'], {
    cwd: repo,
    input: JSON.stringify({ cwd: repo, ...input }),
    encoding: 'utf8',
    env: isolatedEnv(),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const restore = (repo: string) => {
  const r = hook(RESTORE, repo, { hook_event_name: 'SessionStart', source: 'compact' });
  expect(r.code).toBe(0);
  return r.stdout;
};

describe('context restore on a task file in the new layout', () => {
  it('prints the goal paragraph and the main decision lines', () => {
    const { repo } = startedTask(layoutTask({ body }));
    const text = restore(repo);
    expect(text).toContain('Ship the widget in one piece.');
    expect(text).toContain('- D1 🙋 [asked] choose the first option');
    expect(text).toContain('- D2 ☑️ [batch-confirmed] keep the defaults');
  });

  it('leaves out rejected-option sub-lines, criterion sub-lines and the progress list', () => {
    const { repo } = startedTask(layoutTask({ body }));
    const text = restore(repo);
    expect(text).not.toContain('rejected:');
    expect(text).not.toContain('interface:');
    expect(text).not.toContain('loopwright progress');
    expect(text).not.toContain('Now:');
  });

  it('detects a fix task from the kind line in the settings block', () => {
    const { repo } = startedTask(layoutTask({ body, settings: { kind: 'fix' } }));
    expect(restore(repo)).toContain('kind: fix');
  });

  it('prints the first line under an icon Root cause heading of a fix task, and only that line', () => {
    const cause = `## 🌱 Root cause

The cache key drops the locale.
It then serves the wrong page.

## 🧪 Acceptance criteria
`;
    const { repo } = startedTask(layoutTask({ body: `${body}\n${cause}`, settings: { kind: 'fix' } }));
    const text = restore(repo);
    expect(text).toContain('Root cause: The cache key drops the locale.');
    expect(text).not.toContain('serves the wrong page');
  });

  it('does not report a feature task as a fix', () => {
    const { repo } = startedTask(layoutTask({ body }));
    expect(restore(repo)).not.toContain('kind: fix');
  });
});

describe('question check on a task file in the new layout', () => {
  const ask = (repo: string, question: string) =>
    hook(QUESTIONS, repo, {
      hook_event_name: 'PreToolUse',
      tool_name: 'AskUserQuestion',
      tool_input: {
        questions: [
          {
            question,
            header: 'Choice',
            multiSelect: false,
            options: [
              { label: 'Keep it', description: 'The check stays as it is.' },
              { label: 'Drop it', description: 'The check goes away.' },
            ],
          },
        ],
      },
    });

  it('sends back a question that names a decision id from a line with an icon', () => {
    const { repo } = startedTask(layoutTask({ body }));
    const r = ask(repo, 'Should D1 stay as it is?');
    expect(blockReason(r)).toContain('D1');
  });

  it('sends back a question that names a criterion id from a line with sub-lines', () => {
    const { repo } = startedTask(layoutTask({ body }));
    expect(blockReason(ask(repo, 'Is AC1 still what you want?'))).not.toBeNull();
  });

  it('lets a question through when its id is not defined in the file', () => {
    const { repo } = startedTask(layoutTask({ body }));
    expect(blockReason(ask(repo, 'Should D7 stay as it is?'))).toBeNull();
  });
});
