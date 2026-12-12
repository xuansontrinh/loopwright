import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, isolatedEnv, makeRepo, runLw } from './helpers.js';
import { flatBody, slicedBody } from './work-items-fixtures.js';

const HOOK = resolve(__dirname, '../../content/hooks/plain-questions.mjs');
const TASK = 'tasks/t.md';

const head = '# Plain words\n\nkind: feature\nstatus: active\nstage: plan\n\n';

const taskFiles = {
  'a task without slices': head + flatBody(['- W1 ⬜ first [src/a.ts]', '- W2 ✅ second [src/b.ts]']),
  'a task with slices':
    head +
    slicedBody([
      ['- S1 ⬜ [todo] first — AC1', '- W1 ⬜ first'],
      ['- S2 ⬜ [todo] second — AC1', '- W2 ✅ second'],
    ]),
};

function ask(taskFile: string, question: string) {
  const repo = makeRepo();
  writeFileSync(join(repo, '.loopwright', TASK), taskFile);
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  const input = JSON.stringify({
    cwd: repo,
    tool_name: 'AskUserQuestion',
    tool_input: { questions: [{ question, header: 'Check', multiSelect: false, options: [] }] },
  });
  const r = spawnSync('node', [HOOK, '--tool', 'claude'], { cwd: repo, input, encoding: 'utf8', env: isolatedEnv() });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe.each(Object.entries(taskFiles))('question check in %s', (_, taskFile) => {
  it.each(['W1', 'W2'])('a question with the work item id %s outside brackets is sent back', (id) => {
    expect(blockReason(ask(taskFile, `Is the parser change ${id} still what you want?`)) ?? '').toContain(id);
  });

  it.each(['(W2)', '[W2]', '`W2`'])('the same question passes with the id in %s', (labelled) => {
    expect(blockReason(ask(taskFile, 'Is the parser change W2 still what you want?')) ?? '').toContain('W2');
    expect(ask(taskFile, `Is the parser change ${labelled} still what you want?`)).toEqual({
      code: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('an id the task file does not define passes', () => {
    expect(blockReason(ask(taskFile, 'Is the parser change W2 still what you want?')) ?? '').toContain('W2');
    expect(blockReason(ask(taskFile, 'Should the W9 wireless adapter be supported?'))).toBeNull();
  });
});
