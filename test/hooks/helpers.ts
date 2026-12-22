import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export const LW = resolve(__dirname, '../../content/hooks/lw.mjs');
const GUARD = resolve(__dirname, '../../content/hooks/guard-locked-tests.mjs');
const lib = await import(pathToFileURL(resolve(__dirname, '../../content/hooks/lib.mjs')).href);

/** Read a JSON fixture, replacing /REPO in every string (escaping-safe for Windows paths). */
export function loadFixture(path: string, repo: string): any {
  const walk = (v: unknown): unknown =>
    typeof v === 'string'
      ? v.split('/REPO').join(repo)
      : Array.isArray(v)
        ? v.map(walk)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
          : v;
  return walk(JSON.parse(readFileSync(path, 'utf8')));
}

export function git(cwd: string, args: string[]): string {
  return lib.git(cwd, ['-c', 'user.name=Test', '-c', 'user.email=t@example.com', ...args]);
}

/** A committed repo with no .loopwright/ (fresh clone / global install). */
export function makeBareRepo(): string {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-hooks-')));
  git(dir, ['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  git(dir, ['add', '.']);
  git(dir, ['commit', '-q', '-m', 'init']);
  return dir;
}

export function makeRepo(): string {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-hooks-')));
  git(dir, ['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  git(dir, ['add', '.']);
  git(dir, ['commit', '-q', '-m', 'init']);
  scaffoldLoopwright(dir);
  return dir;
}

/** Makes `path` a repo of its own holding `file`, committed unless `commit` is false. */
export function nestedRepo(path: string, file: string, commit = true): void {
  mkdirSync(path);
  git(path, ['init', '-q', '-b', 'main']);
  writeFileSync(join(path, file), 'n1\n');
  if (commit) {
    git(path, ['add', '-A']);
    git(path, ['commit', '-q', '-m', 'init']);
  }
}

export function scaffoldLoopwright(dir: string): void {
  const lw = join(dir, '.loopwright');
  mkdirSync(join(lw, 'state'), { recursive: true });
  mkdirSync(join(lw, 'tasks'), { recursive: true });
  writeFileSync(join(lw, '.gitignore'), '*\n');
}

/** Starts a task whose stage is review, with the profile balanced, in `repo`. */
export function startReviewTask(repo: string): void {
  writeFileSync(
    join(repo, '.loopwright/tasks/t.md'),
    '# T\n\nstatus: active\nstage: review\nprofile: balanced\n\n## Goal\n\nx\n',
  );
  expect(runLw(repo, ['start', 'tasks/t.md']).code).toBe(0);
}

/** Process env with HOME, USERPROFILE and CODEX_HOME pointing into a fresh temp dir, so hooks never read or write the real home or Codex config. */
export function isolatedEnv(env?: Record<string, string>): NodeJS.ProcessEnv {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-home-')));
  return { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex'), ...env };
}

export function runLw(cwd: string, args: string[], input?: string, env?: Record<string, string>) {
  const r = spawnSync('node', [LW, ...args], { cwd, encoding: 'utf8', input, env: isolatedEnv(env) });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

export function expectNoSnapshot(repo: string, role?: string) {
  expect(JSON.parse(runLw(repo, role ? ['brief', role] : ['brief']).stdout).reviewed).toBeUndefined();
  const r = runLw(repo, ['review-diff']);
  expect(r.code).toBe(1);
  expect(r.stderr).toContain('loopwright: no reviewed snapshot; run a full review');
}

/** Runs the locked-test hook in `cwd` on `tool`'s PreToolUse payload, with `toolInput` set in its tool_input. */
export function runGuard(cwd: string, tool: string, toolInput: Record<string, string>) {
  const payload = loadFixture(resolve(__dirname, `../fixtures/hooks/${tool}-pretooluse.json`), cwd);
  Object.assign(payload.tool_input, toolInput);
  const r = spawnSync('node', [GUARD, '--tool', tool], {
    cwd,
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: isolatedEnv(),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** The reason a hook blocked with, or null if it allowed: Claude Code answers on stdout with exit 0, Codex and Junie on stderr with exit 2. */
export function blockReason(r: { code: number | null; stdout?: string; stderr: string }): string | null {
  if (r.code === 2) return r.stderr;
  const out = r.stdout ? JSON.parse(r.stdout) : null;
  return out?.reason ?? out?.hookSpecificOutput?.permissionDecisionReason ?? null;
}
