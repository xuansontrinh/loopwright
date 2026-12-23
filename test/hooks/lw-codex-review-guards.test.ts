import { chmodSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  briefReviewer,
  catalog,
  codexEnv,
  doctor,
  flagValues,
  okChecks,
  readCalls,
  startedRepo,
  validVerdict,
} from './fake-codex.js';
import { codexWith } from './codex-script.js';
import { runLw } from './helpers.js';

type Env = Record<string, string>;

const result = (r: { stdout: string; stderr: string }) => {
  expect(r.stdout, r.stderr).not.toBe('');
  return JSON.parse(r.stdout);
};

const review = (repo: string, PATH: string, env: Env = {}) =>
  result(runLw(repo, ['codex-review'], 'prompt\n', { PATH, ...env }));

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review with a verbose or stuck codex', () => {
  it('keeps the verdict of a run that prints more than 1 MB to stderr', () => {
    const PATH = codexWith(
      `process.stderr.write('x'.repeat(1.2 * 1024 * 1024)); fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(validVerdict))});`,
    );
    expect(review(startedRepo({ codexModel: 'inherit' }), PATH)).toEqual({ verdict: validVerdict });
  });

  it('kills the process the codex launcher started too when the run times out', { timeout: 30_000 }, () => {
    const pidFile = join(realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-pid-'))), 'pid');
    const PATH = codexWith(`
      const kid = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
      fs.writeFileSync(process.env.KID_PID_FILE, String(kid.pid));
      setInterval(() => {}, 1000);`);
    const r = review(startedRepo({ codexModel: 'inherit' }), PATH, {
      KID_PID_FILE: pidFile,
      LOOPWRIGHT_CODEX_TIMEOUT_MS: '2000',
    });
    expect(r.error).toMatch(/timed out/);
    expect(() => process.kill(Number(readFileSync(pidFile, 'utf8')), 0)).toThrow(/ESRCH/);
  });
});

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review call and result checks', () => {
  const run = (extra: Env, repo = startedRepo({ codexModel: 'inherit' })) => {
    const codex = codexEnv(true);
    const r = runLw(repo, ['codex-review'], 'prompt\n', {
      PATH: codex.PATH,
      FAKE_DOCTOR_OUT: doctor(okChecks),
      ...extra,
    });
    return { out: result(r), calls: readCalls(codex.calls) };
  };

  it('adds LOOPWRIGHT_HOOKS to the exclusions already in the codex config', () => {
    const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-codex-home-')));
    writeFileSync(
      join(home, 'config.toml'),
      '[shell_environment_policy]\ninherit = "all"\nexclude = ["AWS_*", \'GH_*\']\n\n[tui]\nexclude = ["no"]\n',
    );
    const { calls } = run({ CODEX_HOME: home, FAKE_EXEC_VERDICT: JSON.stringify(validVerdict) });
    const policy = flagValues(calls.find((c) => c.argv[0] === 'exec')!.argv, '-c').find((v) =>
      v.startsWith('shell_environment_policy.exclude='),
    );
    expect(policy).toBe('shell_environment_policy.exclude=["AWS_*","GH_*","LOOPWRIGHT_HOOKS"]');
  });

  it.each([
    ['an extra top-level property', { ...validVerdict, note: 'extra' }],
    ['a sibling without its fields', { ...validVerdict, siblings: [{}] }],
    ['a finding without its fields', { ...validVerdict, blocking: [{ location: 'a:1' }] }],
  ])('rejects a verdict with %s', (_name, verdict) => {
    const { out } = run({ FAKE_EXEC_VERDICT: JSON.stringify(verdict) });
    expect(out).not.toHaveProperty('verdict');
    expect(out.error).toContain('not a verdict');
  });

  it('accepts a verdict with a complete finding and sibling', () => {
    const verdict = {
      ...validVerdict,
      pass: false,
      blocking: [{ location: 'a:1', expectation: 'x', proof: 'y', scenario: 'z', impact: 'high', confidence: 'mid' }],
      siblings: [{ path: 'a.ts', line: 2, why: 'same' }],
    };
    expect(run({ FAKE_EXEC_VERDICT: JSON.stringify(verdict) }).out).toEqual({ verdict });
  });
});

describe.skipIf(process.platform === 'win32')('brief reviewer with odd Codex output', () => {
  const ready = { FAKE_DOCTOR_OUT: doctor(okChecks) };
  const brief = (env: Env, opts: Parameters<typeof startedRepo>[0] = {}) => {
    const { PATH } = codexEnv(true);
    return briefReviewer(startedRepo(opts), { PATH, ...ready, ...env }).reviewer!;
  };

  it('reports Claude for a doctor list holding null, not a crash', () => {
    const reviewer = brief({ FAKE_DOCTOR_OUT: JSON.stringify({ checks: [null] }) });
    expect(reviewer.cli).toBe('claude');
  });

  it('reports Claude for a model list holding null', () => {
    const reviewer = brief({ FAKE_MODELS_OUT: JSON.stringify({ models: [null] }) });
    expect(reviewer.cli).toBe('claude');
    expect(reviewer.reason).toContain('astra');
  });

  it('reports Claude when codex debug models exits non-zero, whatever it printed', () => {
    const { PATH } = codexEnv(true);
    writeFileSync(
      join(PATH, 'codex'),
      `#!/usr/bin/env node
if (process.argv[2] === 'doctor') process.stdout.write(${JSON.stringify(doctor(okChecks))});
else { process.stdout.write(${JSON.stringify(catalog('gpt-6.2-astra'))}); process.exit(3); }
`,
    );
    chmodSync(join(PATH, 'codex'), 0o755);
    const { reviewer } = briefReviewer(startedRepo(), { PATH });
    expect(reviewer?.cli).toBe('claude');
    expect(reviewer?.reason).toContain('exit 3');
  });

  it('uses the shipped astra model when config.json names no Codex model, so an unlisted one falls back to Claude', () => {
    const repo = startedRepo();
    writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify({ crossAgentReview: 'codex' }));
    const { PATH } = codexEnv(true);
    const { reviewer } = briefReviewer(repo, { PATH, ...ready, FAKE_MODELS_OUT: catalog('gpt-5') });
    expect(reviewer?.cli).toBe('claude');
    expect(reviewer?.reason).toContain('astra');
  });
});
