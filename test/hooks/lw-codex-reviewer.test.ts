import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { briefReviewer, codexEnv, doctor, okChecks, startedRepo, withStatus } from './fake-codex.js';

type Opts = Parameters<typeof startedRepo>[0] & { claudeTool?: boolean };

function reviewer(env: Record<string, string>, { claudeTool = true, ...startOpts }: Opts = {}) {
  return briefReviewer(startedRepo({ codexModel: 'inherit', ...startOpts }), env, claudeTool);
}

describe.skipIf(process.platform === 'win32')('brief reviewer with Codex ready', () => {
  it('reports codex when the doctor shows credentials and provider reachable', () => {
    const { PATH } = codexEnv(true);
    expect(reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(okChecks) }).reviewer?.cli).toBe('codex');
  });

  it('reads doctor checks given as a list', () => {
    const { PATH } = codexEnv(true);
    const out = JSON.stringify({ schemaVersion: 1, overallStatus: 'ok', checks: okChecks });
    expect(reviewer({ PATH, FAKE_DOCTOR_OUT: out }).reviewer?.cli).toBe('codex');
  });

  it('ignores other warnings and a degraded overall status', () => {
    const { PATH } = codexEnv(true);
    const checks = [...okChecks, { id: 'sandbox.seatbelt', status: 'warn', summary: 'no seatbelt' }];
    expect(reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(checks, 'degraded') }).reviewer?.cli).toBe('codex');
  });

  it('gives the reviewer effort of the task profile', () => {
    const { PATH } = codexEnv(true);
    const env = { PATH, FAKE_DOCTOR_OUT: doctor(okChecks) };
    expect(reviewer(env, { profile: 'lean' }).reviewer?.effort).toBe('medium');
    expect(reviewer(env, { profile: 'deep' }).reviewer?.effort).toBe('xhigh');
  });
});

describe.skipIf(process.platform === 'win32')('brief reviewer falling back to Claude', () => {
  it('names the missing codex command', () => {
    const { PATH } = codexEnv(false);
    const b = reviewer({ PATH });
    expect(b.reviewer?.cli).toBe('claude');
    expect(b.reviewer?.reason).toMatch(/codex/i);
    expect(b.reviewer?.reason).toMatch(/PATH|not found|not installed/i);
  });

  it('names credentials that are not ok', () => {
    const { PATH } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(withStatus('auth.credentials', 'fail'), 'degraded') });
    expect(b.reviewer?.cli).toBe('claude');
    expect(b.reviewer?.reason).toMatch(/auth/i);
  });

  it('names a provider that is not reachable', () => {
    const { PATH } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(withStatus('network.provider_reachability', 'fail')) });
    expect(b.reviewer?.cli).toBe('claude');
    expect(b.reviewer?.reason).toMatch(/provider|network/i);
  });

  it('names a doctor that exits non-zero', () => {
    const { PATH } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(okChecks), FAKE_DOCTOR_EXIT: '3' });
    expect(b.reviewer?.cli).toBe('claude');
    expect(b.reviewer?.reason).toMatch(/doctor|exit/i);
  });

  it('names doctor output that is not JSON', () => {
    const { PATH } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_OUT: 'all fine, trust me' });
    expect(b.reviewer?.cli).toBe('claude');
    expect(b.reviewer?.reason).toMatch(/json|parse|invalid/i);
  });

  it('names a doctor that runs over 30 seconds', { timeout: 60_000 }, () => {
    const { PATH } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_SLEEP: 'forever' });
    expect(b.reviewer?.cli).toBe('claude');
    expect(b.reviewer?.reason).toMatch(/timeout|timed out|30/i);
  });
});

describe.skipIf(process.platform === 'win32')('brief reviewer when the setting or the tool says no', () => {
  it('never runs codex when crossAgentReview is off', () => {
    const { PATH, calls } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(okChecks) }, { crossAgentReview: 'off' });
    expect(b.reviewer?.cli).toBe('claude');
    expect(existsSync(calls)).toBe(false);
  });

  it('never runs codex and omits the reviewer field without --tool claude', () => {
    const { PATH, calls } = codexEnv(true);
    const b = reviewer({ PATH, FAKE_DOCTOR_OUT: doctor(okChecks) }, { claudeTool: false });
    expect(b).not.toHaveProperty('reviewer');
    expect(existsSync(calls)).toBe(false);
  });
});
