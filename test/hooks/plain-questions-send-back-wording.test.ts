import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, isolatedEnv, makeRepo, runLw } from './helpers.js';

const HOOK = resolve(__dirname, '../../content/hooks/plain-questions.mjs');
const TASK = 'tasks/t.md';

const TASK_FILE = `# Plain words

kind: feature
status: active
stage: plan

## Goal

Ship it.

## Decisions

- D1 [asked] first choice

## Assumptions

- A1 [confirmed] the runner exists — package.json

## Acceptance criteria

- AC1 first criterion
`;

function sendBack(): string {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright', TASK), TASK_FILE);
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  const input = JSON.stringify({
    session_id: 'sess-1',
    cwd: repo,
    hook_event_name: 'PreToolUse',
    tool_name: 'AskUserQuestion',
    tool_input: {
      questions: [
        {
          question: 'Your D1 decision removed it on purpose, keep it removed?',
          header: 'A1 design',
          multiSelect: false,
          options: [
            { label: 'Keep it removed', description: 'Leave it out.' },
            { label: 'Bring it back', description: 'Restore it.' },
          ],
        },
      ],
    },
    tool_use_id: 'toolu_1',
  });
  const r = spawnSync('node', [HOOK, '--tool', 'claude'], { cwd: repo, input, encoding: 'utf8', env: isolatedEnv() });
  return blockReason({ code: r.status, stdout: r.stdout, stderr: r.stderr }) ?? '';
}

describe('question check send-back wording', () => {
  it('does not claim the user has never seen the ids', () => {
    expect(sendBack()).not.toMatch(/never seen/i);
  });

  it('says the ids have no plain description', () => {
    expect(sendBack()).toMatch(/without a plain description|no plain description/i);
  });

  it('tells the agent a header or option label can carry the id in brackets after a plain word', () => {
    const reason = sendBack();
    expect(reason).toMatch(/header/i);
    expect(reason).toMatch(/label/i);
    expect(reason).toMatch(/brackets/i);
  });
});
