import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexEnv, doctor, flagValues, okChecks, readCalls, startedRepo, validVerdict } from './fake-codex.js';
import { runLw } from './helpers.js';

describe.skipIf(process.platform === 'win32')(
  'lw.mjs codex-review keeps the exclusions the codex config writes in other TOML forms',
  () => {
    const excludes = (toml: string, repoToml?: string) => {
      const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-codex-home-')));
      writeFileSync(join(home, 'config.toml'), toml);
      const codex = codexEnv(true);
      const repo = startedRepo({ codexModel: 'inherit' });
      if (repoToml !== undefined) {
        mkdirSync(join(repo, '.codex'));
        writeFileSync(join(repo, '.codex/config.toml'), repoToml);
      }
      const r = runLw(repo, ['codex-review'], 'prompt\n', {
        PATH: codex.PATH,
        CODEX_HOME: home,
        FAKE_DOCTOR_OUT: doctor(okChecks),
        FAKE_EXEC_VERDICT: JSON.stringify(validVerdict),
      });
      expect(r.stdout, r.stderr).toContain('verdict');
      const exec = readCalls(codex.calls).find((c) => c.argv[0] === 'exec')!;
      return flagValues(exec.argv, '-c').find((v) => v.startsWith('shell_environment_policy.exclude='));
    };
    const want = 'shell_environment_policy.exclude=["EXAMPLE_*","LOOPWRIGHT_HOOKS"]';

    it('carries over the repository config exclusions next to the user config ones', () => {
      expect(excludes('', 'shell_environment_policy.exclude = ["EXAMPLE_*"]\n')).toBe(want);
      expect(
        excludes(
          'shell_environment_policy.exclude = ["USER_*"]\n',
          '[shell_environment_policy]\nexclude = ["REPO_*"]\n',
        ),
      ).toBe('shell_environment_policy.exclude=["USER_*","REPO_*","LOOPWRIGHT_HOOKS"]');
    });

    it('reads a dotted key', () => {
      expect(excludes('shell_environment_policy.exclude = ["EXAMPLE_*"]\n')).toBe(want);
    });

    it('reads a table header with a trailing comment', () => {
      expect(excludes('[shell_environment_policy] # keep secrets out\nexclude = ["EXAMPLE_*"]\n')).toBe(want);
    });

    it('reads an inline table', () => {
      expect(excludes('shell_environment_policy = { inherit = "all", exclude = ["EXAMPLE_*"] }\n')).toBe(want);
    });

    it('reads a multi-line list with comments and a bracket inside a pattern', () => {
      expect(excludes('[shell_environment_policy]\nexclude = [\n  "EXAMPLE_*", # a comment, "quoted"\n]\n')).toBe(want);
      expect(excludes('[shell_environment_policy]\nexclude = ["A[1]"]\n')).toBe(
        'shell_environment_policy.exclude=["A[1]","LOOPWRIGHT_HOOKS"]',
      );
    });
  },
);
