import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dirname } from 'node:path';
import { runLw } from './helpers.js';
import {
  MARKS,
  PROGRESS_CLOSE,
  PROGRESS_OPEN,
  canBlockWrites,
  layoutTask,
  nowLine,
  progressOf,
  startedTask,
  withoutProgress,
} from './task-file-fixtures.js';

const { running } = MARKS;

const run = (repo: string, ...args: string[]) => {
  const r = runLw(repo, args);
  expect(r.code, r.stderr).toBe(0);
  return r;
};

describe('progress list in a file the tool has not written to yet', () => {
  const OLD = '# T\n\nstatus: active\nstage: plan\nplan: confirmed\n\n## Goal\n\nx\n';

  it('inserts the list under the title and changes nothing else but the stage line', () => {
    const { repo, file } = startedTask(OLD);
    run(repo, 'stage', 'test');
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    expect(lines[0]).toBe('# T');
    expect(lines[1]).toBe('');
    expect(lines[2]).toBe(PROGRESS_OPEN);
    expect(text).toContain(PROGRESS_CLOSE);
    expect(progressOf(text)).toContain(`Plan ${MARKS.finished} → Test ${running}  `);
    expect(withoutProgress(text)).toBe(OLD.replace('stage: plan', 'stage: test'));
  });

  it('overwrites a hand edit between the markers and leaves the rest alone', () => {
    const { repo, file } = startedTask(layoutTask());
    const edited = readFileSync(file, 'utf8').replace('stale', 'my own progress notes');
    writeFileSync(file, edited);
    run(repo, 'stage', 'test');
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain('my own progress notes');
    expect(nowLine(progressOf(text))).toBe(`**Now: Test** ${running}`);
    expect(withoutProgress(text)).toBe(withoutProgress(edited).replace('📍 stage: plan', '📍 stage: test'));
  });

  it('keeps CRLF line endings', () => {
    const { repo, file } = startedTask(OLD.replace(/\n/g, '\r\n'));
    run(repo, 'stage', 'test');
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(PROGRESS_OPEN);
    expect(text).not.toMatch(/[^\r]\n/);
  });
});

describe('progress list write errors', () => {
  it.skipIf(!canBlockWrites)(
    'a read-only task folder keeps exit 0 and the usual output, and the warning names the progress list',
    () => {
      const { repo, file } = startedTask(layoutTask());
      chmodSync(dirname(file), 0o555);
      const r = runLw(repo, ['stage', 'test']);
      chmodSync(dirname(file), 0o755);
      expect(r.code).toBe(0);
      expect(Object.keys(JSON.parse(r.stdout)).sort()).toEqual(['header', 'stage']);
      expect(JSON.parse(r.stdout).stage).toBe('test');
      expect(r.stderr).toMatch(/progress/i);
    },
  );
});
