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
  stageLine,
  startedTask,
  withoutProgress,
} from './task-file-fixtures.js';

const { finished, running, notStarted, skipped } = MARKS;

const run = (repo: string, ...args: string[]) => {
  const r = runLw(repo, args);
  expect(r.code, r.stderr).toBe(0);
  return r;
};

describe('progress list for a small feature', () => {
  it('shows Test as skipped while Build runs', () => {
    const { repo, file } = startedTask(layoutTask({ settings: { tier: 'small', kind: 'feature' } }));
    run(repo, 'stage', 'build');
    const lines = progressOf(readFileSync(file, 'utf8'));
    expect(stageLine(lines, 'Test').startsWith(`- ${skipped} `)).toBe(true);
    expect(stageLine(lines, 'Test')).toContain('skipped');
    expect(stageLine(lines, 'Plan').startsWith(`- ${finished} `)).toBe(true);
    expect(stageLine(lines, 'Build').startsWith(`- ${running} `)).toBe(true);
  });

  it('still runs Test for a small fix', () => {
    const { repo, file } = startedTask(layoutTask({ settings: { tier: 'small', kind: 'fix' } }));
    run(repo, 'stage', 'build');
    const lines = progressOf(readFileSync(file, 'utf8'));
    expect(stageLine(lines, 'Test').startsWith(`- ${finished} `)).toBe(true);
  });
});

describe('progress list for a large task', () => {
  const slices = `## 🧩 Slices

- S1 ✅ [passed] first part — AC1
- S2 🧪 [tested] second part — AC2
- S3 ⬜ [todo] third part — AC3
`;
  const withSlices = (tier: string) => layoutTask({ settings: { tier }, body: `## 🎯 Goal\n\nShip it.\n\n${slices}` });

  it('adds a Parts line counting the passed slices', () => {
    const { repo, file } = startedTask(withSlices('large'));
    run(repo, 'stage', 'build');
    expect(progressOf(readFileSync(file, 'utf8')).join('\n')).toContain('Parts: 1 of 3 passed');
  });

  it('puts the Parts line directly under the Now line', () => {
    const { repo, file } = startedTask(withSlices('large'));
    run(repo, 'stage', 'build');
    const lines = progressOf(readFileSync(file, 'utf8'));
    expect(lines[lines.findIndex((l) => l.includes('Now:')) + 1]).toBe('🧩 Parts: 1 of 3 passed');
  });

  it('has no Parts line for a standard task', () => {
    const { repo, file } = startedTask(withSlices('standard'));
    run(repo, 'stage', 'build');
    expect(progressOf(readFileSync(file, 'utf8')).join('\n')).not.toContain('Parts:');
  });
});

describe('progress list when the task is done', () => {
  it('writes every stage finished before the state is deleted', () => {
    const { repo, file } = startedTask(layoutTask());
    for (const stage of ['test', 'build', 'review']) run(repo, 'stage', stage);
    run(repo, 'done');
    const lines = progressOf(readFileSync(file, 'utf8'));
    for (const name of ['Plan', 'Test', 'Build', 'Review', 'Done']) {
      expect(stageLine(lines, name).startsWith(`- ${finished} `), name).toBe(true);
    }
    expect(lines.join('\n')).not.toContain(running);
    expect(lines.join('\n')).not.toContain(notStarted);
    expect(runLw(repo, ['status']).code).toBe(1);
  });
});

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
    expect(stageLine(progressOf(text), 'Test').startsWith(`- ${running} `)).toBe(true);
    expect(withoutProgress(text)).toBe(OLD.replace('stage: plan', 'stage: test'));
  });

  it('overwrites a hand edit between the markers and leaves the rest alone', () => {
    const { repo, file } = startedTask(layoutTask());
    const edited = readFileSync(file, 'utf8').replace('stale', 'my own progress notes');
    writeFileSync(file, edited);
    run(repo, 'stage', 'test');
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain('my own progress notes');
    expect(nowLine(progressOf(text))).toBe(`${running} **Now: Test**`);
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
