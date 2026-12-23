import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/core/config.js';
import { makeRepo, runLw } from './helpers.js';

export const TASK = 'tasks/t.md';

export type Check = { id: string; status: string; summary: string };
export type Call = {
  argv: string[];
  hooks: string | null;
  cwd: string;
  stdin?: string;
  stdinState?: 'closed' | 'open';
  /** The real path of the -C folder (the working folder without -C), taken while codex runs. */
  work?: string;
};

export const okChecks: Check[] = [
  { id: 'auth.credentials', status: 'ok', summary: 'credentials found' },
  { id: 'network.provider_reachability', status: 'ok', summary: 'provider reachable' },
];

/** The shape `codex doctor --json` prints: checks keyed by check id. */
export const doctor = (checks: Check[], overallStatus = 'ok') =>
  JSON.stringify({
    schemaVersion: 1,
    overallStatus,
    checks: Object.fromEntries(checks.map((c) => [c.id, c])),
  });

export const withStatus = (id: string, status: string) =>
  okChecks.map((c) => (c.id === id ? { ...c, status, summary: `${id} is ${status}` } : c));

type CatalogEntry = string | { slug: string; levels?: string[]; visibility?: 'list' | 'hide' };

/** The shape `codex debug models` prints; an entry with `levels` lists them as supported_reasoning_levels. */
export const catalog = (...entries: CatalogEntry[]) =>
  JSON.stringify({
    models: entries.map((e) => {
      const { slug, levels, visibility = 'list' } = typeof e === 'string' ? { slug: e } : e;
      return {
        slug,
        visibility,
        supported_in_api: true,
        ...(levels && { supported_reasoning_levels: levels.map((effort) => ({ effort, description: effort })) }),
      };
    }),
  });

export const validVerdict = {
  pass: true,
  blocking: [],
  undecided: [],
  minor: [],
  droppedCount: 0,
  siblings: [],
  approach: { advice: 'none', why: 'nothing blocks' },
  blockedChecks: [],
};

// The fake answers from env vars: FAKE_DOCTOR_OUT/EXIT/SLEEP for `doctor`, FAKE_MODELS_OUT for `debug models`,
// FAKE_EXEC_VERDICT/EXIT/HANG/PID_FILE for `exec`. Every call is appended to the calls log as one JSON line.
const fakeCodexSource = (calls: string) => `#!/usr/bin/env node
const fs = require('fs');
const argv = process.argv.slice(2);
const env = process.env;
const log = (extra) =>
  fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ argv, hooks: env.LOOPWRIGHT_HOOKS ?? null, cwd: process.cwd(), ...extra }) + '\\n');
const hang = () => setInterval(() => {}, 1000);
const work = argv.includes('-C') ? argv[argv.indexOf('-C') + 1] : process.cwd();

if (argv[0] === 'doctor') {
  log({});
  if (env.FAKE_DOCTOR_SLEEP) hang();
  else {
    process.stdout.write(env.FAKE_DOCTOR_OUT ?? '');
    process.exit(Number(env.FAKE_DOCTOR_EXIT ?? 0));
  }
} else if (argv[0] === 'debug' && argv[1] === 'models') {
  log({});
  process.stdout.write(env.FAKE_MODELS_OUT ?? '');
} else if (argv[0] === 'exec') {
  let stdin = '';
  let settled = false;
  const finish = (stdinState) => {
    if (settled) return;
    settled = true;
    log({ stdin, stdinState, work: fs.realpathSync(work) });
    if (env.FAKE_EXEC_PID_FILE) fs.writeFileSync(env.FAKE_EXEC_PID_FILE, String(process.pid));
    const out = argv[argv.indexOf('-o') + 1];
    if (env.FAKE_EXEC_VERDICT !== undefined) fs.writeFileSync(out, env.FAKE_EXEC_VERDICT);
    if (env.FAKE_EXEC_HANG) hang();
    else process.exit(Number(env.FAKE_EXEC_EXIT ?? 0));
  };
  process.stdin.on('data', (d) => (stdin += d));
  process.stdin.on('end', () => finish('closed'));
  setTimeout(() => finish('open'), 5000);
} else {
  process.exit(1);
}
`;

/**
 * A PATH holding only node, the git executable and, when `installed` is set, a codex stand-in
 * that logs every call to `calls`. `FAKE_*` variables passed in the env of a command steer its answers.
 */
export function codexEnv(installed: boolean) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-codex-')));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  symlinkSync(execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), join(bin, 'git'));
  const calls = join(root, 'calls.log');
  if (installed) {
    writeFileSync(join(bin, 'codex'), fakeCodexSource(calls));
    chmodSync(join(bin, 'codex'), 0o755);
  }
  return { PATH: bin, root, calls };
}

export function readCalls(calls: string): Call[] {
  let text: string;
  try {
    text = readFileSync(calls, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  return text
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

/** Every value that follows `flag` in `argv`, in order. */
export const flagValues = (argv: string[], flag: string) =>
  argv.flatMap((a, i) => (a === flag && i + 1 < argv.length ? [argv[i + 1]!] : []));

/** A repo with a started task, config.json written from the defaults with the given overrides. */
export function startedRepo(
  opts: { profile?: string; crossAgentReview?: string; codexModel?: string; codexReviewSetup?: string } = {},
): string {
  const repo = makeRepo();
  writeFileSync(
    join(repo, '.loopwright', TASK),
    `# T\n\nstatus: active\nstage: plan\nprofile: ${opts.profile ?? 'balanced'}\n\n## Goal\n\nx\n`,
  );
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  const config = {
    ...DEFAULT_CONFIG,
    crossAgentReview: opts.crossAgentReview ?? 'codex',
    ...(opts.codexReviewSetup !== undefined && { codexReviewSetup: opts.codexReviewSetup }),
    models: {
      ...DEFAULT_CONFIG.models,
      crossAgentReviewer: {
        ...DEFAULT_CONFIG.models.crossAgentReviewer,
        codex: opts.codexModel ?? DEFAULT_CONFIG.models.crossAgentReviewer.codex,
      },
    },
  };
  writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify(config));
  return repo;
}

/** `brief reviewer` parsed, with `--tool claude` unless `claudeTool` is false. */
export function briefReviewer(
  repo: string,
  env: Record<string, string>,
  claudeTool = true,
): { reviewer?: { cli: string; reason: string; effort?: string; model?: string } } {
  const r = runLw(repo, ['brief', 'reviewer', ...(claudeTool ? ['--tool', 'claude'] : [])], undefined, env);
  expect(r.code).toBe(0);
  return JSON.parse(r.stdout);
}

/** `brief reviewer` for a repo whose codex answers doctor with healthy checks and `debug models` with `models`. */
export function reviewerWithModels(codexModel: string, models: string, profile = 'balanced') {
  const { PATH, calls } = codexEnv(true);
  const env = { PATH, FAKE_DOCTOR_OUT: doctor(okChecks), FAKE_MODELS_OUT: models };
  const { reviewer } = briefReviewer(startedRepo({ codexModel, profile }), env);
  return { reviewer, debugCalls: readCalls(calls).filter((c) => c.argv[0] === 'debug') };
}
