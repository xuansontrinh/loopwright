import { describe, expect, it } from 'vitest';
import { createTempGitRepo, runCli } from './helpers.js';
import { catalog, codexEnv, readCalls } from './hooks/fake-codex.js';

describe.skipIf(process.platform === 'win32')('global init model list', () => {
  it('asks codex once across the preview and the apply pass', () => {
    const repo = createTempGitRepo('lw-global-calls-');
    const { PATH, calls } = codexEnv(true);
    const r = runCli(repo, ['init', '--global'], {
      input: 'y\n',
      env: { PATH, FAKE_MODELS_OUT: catalog('gpt-6.3-astra') },
    });
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain('Apply these changes');
    expect(readCalls(calls).filter((c) => c.argv[0] === 'debug')).toHaveLength(1);
  });
});
