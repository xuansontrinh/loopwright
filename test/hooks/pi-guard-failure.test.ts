import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { contentCopy, expectNoTrouble, startPi, type PiSession } from './fake-pi.js';
import { readJson } from '../helpers.js';
import { buildTask } from './stop-gate-helpers.js';

const LOCKED = 'test/t.test.ts';

/** A copy of loopwright's content in which `script` holds `code`, or is missing. */
function damaged(script: string, code?: string): string {
  const copy = contentCopy();
  const path = join(copy, 'hooks', script);
  if (code === undefined) rmSync(path);
  else writeFileSync(path, code);
  return copy;
}

/** Makes every start of node fail in this process, by path and by name. */
function withoutNode(): void {
  const { execPath } = process;
  const empty = mkdtempSync(join(tmpdir(), 'lw-no-node-'));
  process.execPath = join(empty, 'node');
  onTestFinished(() => void (process.execPath = execPath));
  vi.stubEnv('PATH', empty);
}

/** Makes the guard itself fail on this task, which it reports without an exit code. */
function breakLocks(repo: string): void {
  const dir = join(repo, '.loopwright/state');
  const [name] = readdirSync(dir).filter((file) => file.endsWith('.json'));
  const path = join(dir, name!);
  writeFileSync(path, JSON.stringify({ ...readJson(path), lockedTests: [null] }));
}

/** The user got a warning from loopwright; pi got no error and the user no dialog. */
function expectOnlyWarned({ warnings, errors, dialogs }: PiSession): void {
  expect({ errors, dialogs }).toEqual({ errors: [], dialogs: [] });
  expect(warnings.join('\n')).toContain('loopwright');
}

const THROWS = 'throw new Error("broken script");\n';
const FAILURES: [what: string, copy: () => string, prepare?: (repo: string) => void][] = [
  ['throws', () => damaged('guard-locked-tests.mjs', THROWS)],
  ['is killed', () => damaged('guard-locked-tests.mjs', "process.kill(process.pid, 'SIGKILL');\n")],
  ['is missing', () => damaged('guard-locked-tests.mjs')],
  ['cannot be started', contentCopy, withoutNode],
  ['reports an error of its own', contentCopy, breakLocks],
];

describe.each([
  ['the interactive mode', true],
  ['print mode', false],
])('a pi session in %s', (_mode, hasUI) => {
  it.each(FAILURES)('lets the edit through with a warning when the guard %s', async (_what, copy, prepare) => {
    const repo = buildTask();
    const pi = await startPi(repo, { copies: [copy()], hasUI });
    prepare?.(repo);
    expect(await pi.toolCall('edit', LOCKED)).toBeNull();
    expectOnlyWarned(pi);
  });

  it('ends the run with a warning when the stop gate crashes', async () => {
    const pi = await startPi(buildTask(), { copies: [damaged('stop-gate.mjs', THROWS)], hasUI });
    await pi.prompt();
    expect(pi.continuedWith).toEqual([]);
    expectOnlyWarned(pi);
  });

  it('goes on after a compaction with a warning when context restore crashes', async () => {
    const pi = await startPi(buildTask('test'), { copies: [damaged('reinject-context.mjs', THROWS)], hasUI });
    await pi.compact('between two turns');
    expect(pi.modelCalls.length).toBeGreaterThan(pi.callsBeforeCompaction);
    expectOnlyWarned(pi);
  });
});

// Node refuses these, so pi's own tool reports them: https://nodejs.org/api/url.html#urlfileurltopathurl-options
it.each(['file:///%zz', 'file:///test%2Ft.test.ts'])('leaves %s, which names no file, to pi', async (path) => {
  const pi = await startPi(buildTask());
  for (const tool of ['edit', 'write']) expect(await pi.toolCall(tool, path)).toBeNull();
  expect(pi.errors).toEqual([]);
  expect(pi.dialogs).toEqual([]);
  expect(await pi.toolCall('edit', LOCKED)).toContain('locked acceptance test');
});

it('stays silent while every protection works', async () => {
  const pi = await startPi(buildTask('test'), { hasUI: false });
  expect(await pi.toolCall('edit', LOCKED)).toBeNull();
  await pi.compact('while idle');
  expectNoTrouble(pi);
});
