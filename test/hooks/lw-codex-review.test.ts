import { existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  catalog,
  codexEnv,
  doctor,
  flagValues,
  okChecks,
  readCalls,
  startedRepo,
  validVerdict,
  type Call,
} from './fake-codex.js';
import { runLw } from './helpers.js';

const PROMPT = 'Follow the reviewer prompt. Task file: `t.md` costs $5 "quoted"\nChange review.\n';

type Env = Record<string, string | undefined>;

const parsed = (r: { stdout: string; stderr: string }) => {
  expect(r.stdout, r.stderr).not.toBe('');
  return JSON.parse(r.stdout);
};

function setup(opts: Parameters<typeof startedRepo>[0] = {}) {
  const codex = codexEnv(true);
  const repo = startedRepo({ codexModel: 'inherit', ...opts });
  const run = (extra: Env) => {
    const env: Env = {
      PATH: codex.PATH,
      FAKE_DOCTOR_OUT: doctor(okChecks),
      FAKE_MODELS_OUT: catalog('gpt-6.2-astra'),
      ...extra,
    };
    const defined = Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined);
    return runLw(repo, ['codex-review'], PROMPT, Object.fromEntries(defined));
  };
  const review = (extra: Env = {}) => {
    const r = run({ FAKE_EXEC_VERDICT: JSON.stringify(validVerdict), ...extra });
    return { code: r.code, result: parsed(r) };
  };
  const execCalls = (): Call[] => readCalls(codex.calls).filter((c) => c.argv[0] === 'exec');
  const execCall = (): Call => execCalls()[0]!;
  return { repo, run, review, execCall, execCalls };
}

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review result', () => {
  it('prints only the verdict when codex writes a valid verdict', () => {
    const { review } = setup();
    const { code, result } = review();
    expect(code).toBe(0);
    expect(result).toEqual({ verdict: validVerdict });
  });

  it.each([
    ['codex exits non-zero', { FAKE_EXEC_VERDICT: JSON.stringify(validVerdict), FAKE_EXEC_EXIT: '2' }],
    ['codex writes no verdict file', { FAKE_EXEC_VERDICT: undefined }],
    ['codex writes text that is not JSON', { FAKE_EXEC_VERDICT: 'looks fine to me' }],
    ['codex writes JSON that is not a verdict', { FAKE_EXEC_VERDICT: JSON.stringify({ pass: 'yes' }) }],
  ])('prints an error and no verdict when %s', (_name, extra) => {
    const { review } = setup();
    const { result } = review(extra);
    expect(result).toEqual({ error: expect.stringMatching(/\S/) });
  });

  it('does not take a verdict left by an earlier run', () => {
    const { review } = setup();
    expect(review().result.verdict).toEqual(validVerdict);
    const { result } = review({ FAKE_EXEC_VERDICT: undefined });
    expect(result).toEqual({ error: expect.stringMatching(/\S/) });
  });

  it('kills codex and prints a timeout error when it runs past the timeout', { timeout: 30_000 }, () => {
    const pidFile = join(realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-pid-'))), 'pid');
    const { run } = setup();
    const result = parsed(
      run({
        FAKE_EXEC_HANG: '1',
        FAKE_EXEC_PID_FILE: pidFile,
        LOOPWRIGHT_CODEX_TIMEOUT_MS: '2000',
      }),
    );
    expect(result).toEqual({ error: expect.stringMatching(/timeout|timed out/i) });
    expect(() => process.kill(Number(readFileSync(pidFile, 'utf8')), 0)).toThrow(/ESRCH/);
  });
});

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review codex exec call', () => {
  it('passes the prompt as the last argument and closes stdin', () => {
    const { review, execCall } = setup();
    review();
    const call = execCall();
    expect(call.argv.at(-1)).toContain(PROMPT);
    expect(call.stdinState).toBe('closed');
    expect(call.stdin).toBe('');
  });

  it('runs in a workspace-write sandbox with the verdict schema', () => {
    const { review, execCall } = setup();
    review();
    const { argv } = execCall();
    expect(flagValues(argv, '--sandbox')).toEqual(['workspace-write']);
    const [schema] = flagValues(argv, '--output-schema');
    expect(schema).toMatch(/schemas[\\/]verdict\.json$/);
    expect(existsSync(schema!)).toBe(true);
  });

  it('names no folder of its own with -C: only the worktree root, if any', () => {
    const { repo, review, execCall } = setup();
    review();
    expect(flagValues(execCall().argv, '-C').filter((folder) => folder !== repo)).toEqual([]);
  });

  it('writes the verdict to the same file under .loopwright every run', () => {
    const { repo, review, execCalls } = setup();
    review();
    review();
    const [first, second] = execCalls().map((c) => flagValues(c.argv, '-o')[0]!);
    expect(second).toBe(first);
    expect(relative(join(repo, '.loopwright'), first!).startsWith('..')).toBe(false);
  });

  it('has no reviewer-snapshot command', () => {
    const { repo } = setup();
    const r = runLw(repo, ['reviewer-snapshot', 'save']);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('usage: lw.mjs');
    const commands = r.stderr.match(/<([^>]*)>/)![1]!.split('|');
    expect(commands).toContain('codex-review');
    expect(commands).not.toContain('reviewer-snapshot');
  });

  it('keeps loopwright hooks off for codex but hides the setting from the commands codex runs', () => {
    const { review, execCall } = setup();
    review();
    const call = execCall();
    expect(call.hooks).toBe('off');
    expect(flagValues(call.argv, '-c')).toContain('shell_environment_policy.exclude=["LOOPWRIGHT_HOOKS"]');
  });

  it.each([
    ['balanced', 'high'],
    ['lean', 'medium'],
  ])('sets the reasoning effort of the %s profile', (profile, effort) => {
    const { review, execCall } = setup({ profile });
    review();
    expect(flagValues(execCall().argv, '-c')).toContain(`model_reasoning_effort=${effort}`);
  });

  it('passes the effort the model supports when the profile effort is not listed', () => {
    const models = catalog({ slug: 'gpt-6.2-astra', levels: ['low', 'medium'] });
    const { review, execCall } = setup({ codexModel: 'gpt-6.2-astra' });
    review({ FAKE_MODELS_OUT: models });
    expect(flagValues(execCall().argv, '-c')).toContain('model_reasoning_effort=medium');
  });

  it('passes the reviewer model when one is configured and listed', () => {
    const { review, execCall } = setup({ codexModel: 'gpt-6.2-astra' });
    review();
    expect(flagValues(execCall().argv, '-m')).toEqual(['gpt-6.2-astra']);
  });

  it('leaves out -m for inherit', () => {
    const { review, execCall } = setup({ codexModel: 'inherit' });
    review();
    expect(execCall().argv).not.toContain('-m');
  });
});
