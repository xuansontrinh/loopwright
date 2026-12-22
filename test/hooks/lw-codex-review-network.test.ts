import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexEnv, doctor, flagValues, okChecks, readCalls, startedRepo } from './fake-codex.js';
import { runLw } from './helpers.js';

// https://developers.openai.com/codex/config-reference (sandbox_workspace_write.network_access)
const NETWORK_ON = 'sandbox_workspace_write.network_access=true';

function networkSettings(env: Record<string, string> = {}) {
  const { PATH, calls } = codexEnv(true);
  runLw(startedRepo({ codexModel: 'inherit' }), ['codex-review'], 'prompt\n', {
    PATH,
    FAKE_DOCTOR_OUT: doctor(okChecks),
    ...env,
  });
  const exec = readCalls(calls).find((c) => c.argv[0] === 'exec')!;
  return flagValues(exec.argv, '-c').filter((v) => v.includes('network_access'));
}

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review network access', () => {
  it('allows network access inside the sandbox for the review run', () => {
    expect(networkSettings()).toEqual([NETWORK_ON]);
  });

  it('overrides a Codex config that turns network access off and leaves that file unchanged', () => {
    const codexHome = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-codex-home-')));
    const config = join(codexHome, 'config.toml');
    const text = '[sandbox_workspace_write]\nnetwork_access = false\n';
    writeFileSync(config, text);
    expect(networkSettings({ CODEX_HOME: codexHome })).toEqual([NETWORK_ON]);
    expect(readFileSync(config, 'utf8')).toBe(text);
  });
});
