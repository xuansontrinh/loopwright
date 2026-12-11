import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { MARKS, layoutTask, nowLine, progressOf, startedTask } from './task-file-fixtures.js';

describe('progress list while waiting for the user', () => {
  it('clears a wait when the stage moves on', () => {
    const { repo, file } = startedTask(layoutTask());
    const lw = (...args: string[]) => {
      expect(runLw(repo, args).code).toBe(0);
      return nowLine(progressOf(readFileSync(file, 'utf8')));
    };
    expect(lw('await-user', 'question')).toBe(`**Now: Plan** · waiting for you (question) ${MARKS.paused}`);
    expect(lw('stage', 'test')).toBe(`**Now: Test** ${MARKS.running}`);
  });

  it('shows a background Codex review as running, not as waiting for the user', () => {
    const { repo, file } = startedTask(layoutTask());
    runLw(repo, ['stage', 'test']);
    runLw(repo, ['stage', 'build']);
    runLw(repo, ['stage', 'review']);
    expect(runLw(repo, ['await-user', 'codex review running']).code).toBe(0);
    const text = readFileSync(file, 'utf8');
    const now = nowLine(progressOf(text));
    expect(now).toBe(`**Now: Review** · codex review running ${MARKS.running}`);
    expect(progressOf(text)).not.toContain(MARKS.paused);
  });
});
