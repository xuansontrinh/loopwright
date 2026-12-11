import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexWith } from './codex-script.js';
import { startedRepo, validVerdict } from './fake-codex.js';
import { git, runLw } from './helpers.js';

const WRITE_VERDICT = `fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(validVerdict))});`;

function review(exec: string, prepare: (repo: string) => void = () => {}, env: Record<string, string> = {}) {
  const repo = startedRepo({ codexModel: 'inherit' });
  prepare(repo);
  const r = runLw(repo, ['codex-review'], 'Blind pass.\n', { PATH: codexWith(exec), ...env });
  expect(r.stdout, r.stderr).not.toBe('');
  return JSON.parse(r.stdout);
}

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review names changed files', () => {
  it('names the file when codex edits it and then exits non-zero', () => {
    const result = review(`fs.writeFileSync('a.txt', 'edited\\n'); console.error('interrupted'); process.exit(2);`);
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toContain('codex exited 2: interrupted');
    expect(result.error).toContain('codex changed files during the review: a.txt');
  });

  it('names the file when codex edits it and then times out', { timeout: 30_000 }, () => {
    const result = review(`fs.writeFileSync('a.txt', 'edited\\n'); setInterval(() => {}, 1000);`, undefined, {
      LOOPWRIGHT_CODEX_TIMEOUT_MS: '2000',
    });
    expect(result.error).toMatch(/timed out.*a\.txt/);
  });

  it('names a file the repository tracks under .loopwright', () => {
    const result = review(`fs.appendFileSync('.loopwright/config.json', ' '); ${WRITE_VERDICT}`, (repo) =>
      git(repo, ['add', '-f', '.loopwright/config.json']),
    );
    expect(result.error).toContain('.loopwright/config.json');
  });

  it('keeps the verdict when the repository tracks the task file', () => {
    const result = review(WRITE_VERDICT, (repo) => git(repo, ['add', '-f', '.loopwright/tasks/t.md']));
    expect(result).toEqual({ verdict: validVerdict });
  });

  it('names a tracked script whose only change is its executable bit', () => {
    const result = review(`fs.chmodSync('run.sh', 0o755); ${WRITE_VERDICT}`, (repo) => {
      writeFileSync(join(repo, 'run.sh'), 'echo hi\n');
      chmodSync(join(repo, 'run.sh'), 0o644);
      git(repo, ['add', 'run.sh']);
      git(repo, ['commit', '-q', '-m', 'script']);
    });
    expect(result.error).toContain('run.sh');
  });
});
