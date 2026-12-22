import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';

const launch = /^### implementer$[\s\S]*?```bash\n([\s\S]*?)```/m.exec(readRepoFile('docs/headless-launch.md'))![1]!;

function expectNoLaunch(flags: string[], lockedTests: unknown, setup = '') {
  const dir = mkdtempSync(join(tmpdir(), 'lw-launch-'));
  const lw = join(dir, 'lw.mjs');
  writeFileSync(lw, `console.log(${JSON.stringify(JSON.stringify({ lockedTests }))});\n`);
  const run = spawnSync('bash', [...flags, '-c', `claude() { :; }\n${setup}\n${launch}`], {
    env: { ...process.env, ROOT: dir, LW: lw, OUT: dir, PROMPT: 'Task file: task.md' },
  });
  expect(run.status).not.toBe(0);
  // The launch redirects into run.json, so the file exists once claude is started.
  expect(existsSync(join(dir, 'run.json'))).toBe(false);
}

describe.skipIf(process.platform === 'win32')('implementer launch with unreadable locks', () => {
  describe.each([{ flags: [] }, { flags: ['-e'] }])('under bash $flags', ({ flags }) => {
    it.each([
      ['is a string', ''],
      ['has an entry without a path', [{}]],
      ['has an entry with an empty path', [{ path: '' }]],
    ])('does not start claude when lockedTests %s', (_, lockedTests) => {
      expectNoLaunch(flags, lockedTests);
    });

    // root reads a file whatever its mode.
    it.skipIf(process.getuid?.() === 0)('does not start claude when the written paths cannot be read back', () => {
      expectNoLaunch(flags, [{ path: 'a.test.ts' }], 'umask 444');
    });
  });
});
