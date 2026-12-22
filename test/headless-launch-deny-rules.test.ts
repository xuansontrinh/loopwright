import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readJson, readRepoFile } from './helpers.js';

const section = readRepoFile('docs/headless-launch.md')
  .split(/^### implementer$/m)[1]!
  .split(/^### /m)[0]!;
const launch = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n');

const SHELLS = [
  { shell: 'bash', flags: [] },
  { shell: 'bash -e', flags: ['-e'] },
];

/** The fields the launch reads, as a real `claude -p --output-format json` run prints them. */
const resultWith = (...commands: string[]) =>
  JSON.stringify({
    type: 'result',
    permission_denials: commands.map((command) => ({
      tool_name: 'Bash',
      tool_use_id: 'toolu_0',
      tool_input: { command, description: 'x' },
    })),
  });

/** Added to the stand-in `claude`, which prints nothing by itself. */
const printing = (out: string, exit = 0) =>
  `process.stdout.write(${JSON.stringify(out)});\nprocess.exitCode = ${exit};\n`;

function runLaunch(flags: string[], status: { out: string; exit?: number }, rootName = 'repo', claude = '') {
  const dir = mkdtempSync(join(tmpdir(), 'lw-launch-'));
  const root = join(dir, rootName);
  const argsFile = join(dir, 'claude-args.json');
  const savedFile = join(dir, 'saved.txt');
  mkdirSync(root);
  writeFileSync(join(dir, 'launch.sh'), launch);
  writeFileSync(
    join(dir, 'lw.mjs'),
    `import { readFileSync, writeFileSync } from 'node:fs';
if (process.argv[2] === 'save') writeFileSync(process.env.SAVED, readFileSync(0));
else {
  process.stdout.write(process.env.STATUS_OUT);
  process.exitCode = Number(process.env.STATUS_EXIT);
}
`,
  );
  writeFileSync(
    join(dir, 'claude'),
    "#!/usr/bin/env node\nrequire('node:fs').writeFileSync(process.env.CLAUDE_ARGS, JSON.stringify(process.argv.slice(2)));\n" +
      claude,
  );
  chmodSync(join(dir, 'claude'), 0o755);
  const run = spawnSync('bash', [...flags, join(dir, 'launch.sh')], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}${delimiter}${process.env['PATH']}`,
      ROOT: root,
      LW: join(dir, 'lw.mjs'),
      OUT: dir,
      PROMPT: 'Task file: task.md',
      STATUS_OUT: status.out,
      STATUS_EXIT: String(status.exit ?? 0),
      CLAUDE_ARGS: argsFile,
      SAVED: savedFile,
    },
  });
  const args: string[] | undefined = existsSync(argsFile) ? readJson(argsFile) : undefined;
  const saved = existsSync(savedFile) ? readFileSync(savedFile, 'utf8') : undefined;
  return { root, args, saved, exitCode: run.status, stderr: run.stderr };
}

const statusWith = (paths: string[]) => ({ out: JSON.stringify({ lockedTests: paths.map((path) => ({ path })) }) });

function denyRules(args: string[]): string[] {
  const rules: string[] = [];
  let denying = false;
  for (const arg of args) {
    if (arg.startsWith('-')) denying = arg === '--disallowedTools';
    else if (denying) rules.push(arg);
  }
  return rules;
}

function expectRules(flags: string[], paths: string[], written: string[], rootName?: string) {
  const { root, args, exitCode, stderr } = runLaunch(flags, statusWith(paths), rootName);
  expect(exitCode, stderr).toBe(0);
  const rootInRule = root.slice(1).replace(/[[\]\\)]/g, '?');
  expect(denyRules(args!)).toEqual(written.map((path) => `Edit(//${rootInRule}/${path})`));
}

// Windows does not allow these file names.
describe.skipIf(process.platform === 'win32')('implementer launch deny rules', () => {
  describe.each(SHELLS)('under $shell', ({ flags }) => {
    it.each([
      ['in a file name', 'tests/one\ntest.ts'],
      ['in a folder name', 'tests/one\ntwo/a.test.ts'],
      ['at the end of a file name', 'tests/one.test.ts\n'],
    ])('keeps a locked test with a line break %s in one rule', (_, path) => {
      const paths = ['tests/with space.test.ts', path];
      expectRules(flags, paths, paths);
    });

    it.each([
      ['square brackets', 'tests/[id].test.ts', 'tests/?id?.test.ts'],
      ['square brackets in a folder name', 'tests/[...slug]/a.test.ts', 'tests/?...slug?/a.test.ts'],
      ['a backslash', 'tests/a\\b.ts', 'tests/a?b.ts'],
      ['a closing parenthesis before a space', 'tests/a) b.ts', 'tests/a? b.ts'],
      ['a closing parenthesis before a comma', 'tests/(a),b.ts', 'tests/(a?,b.ts'],
      ['a line break next to square brackets', 'tests/[a]\nb.ts', 'tests/?a?\nb.ts'],
    ])('writes pattern symbols as ? for %s', (_, path, written) => {
      expectRules(flags, [path], [written]);
    });

    it('writes pattern symbols in the checkout folder path as ?', () => {
      expectRules(flags, ['tests/a.test.ts'], ['tests/a.test.ts'], 'my [old] repo\\copy (2) x');
    });

    it('starts claude without --disallowedTools when no test is locked', () => {
      const { args, exitCode, stderr } = runLaunch(flags, statusWith([]));
      expect(exitCode, stderr).toBe(0);
      expect(args).toContain('loopwright-implementer');
      expect(args).not.toContain('--disallowedTools');
      expect(args).not.toContain('');
    });

    it.each([
      ['status fails', { out: JSON.stringify({ lockedTests: [] }), exit: 1 }],
      ['status prints no JSON', { out: 'not json' }],
      ['status has no lockedTests', { out: '{}' }],
    ])('does not start claude when %s', (_, status) => {
      const { args, exitCode } = runLaunch(flags, status);
      expect(exitCode).not.toBe(0);
      expect(args).toBeUndefined();
    });
  });
});

describe.skipIf(process.platform === 'win32').each(SHELLS)('implementer launch result under $shell', ({ flags }) => {
  it('saves a report Claude Code refused to save, word for word, from the denied calls', () => {
    const report = 'returns {"a":1} now\n\n- it\'s $x';
    const denied = resultWith('git push', `node lw.mjs save report <<'LW_TEXT'\n${report}\nLW_TEXT`);
    const { saved, exitCode, stderr } = runLaunch(flags, statusWith([]), 'repo', printing(denied));
    expect(exitCode, stderr).toBe(0);
    expect(saved).toBe(report);
  });

  it.each([
    ['no save report call was refused', resultWith('git push')],
    ['the run printed nothing', ''],
  ])('saves nothing when %s', (_, out) => {
    const { saved, exitCode, stderr } = runLaunch(flags, statusWith([]), 'repo', printing(out));
    expect(exitCode, stderr).toBe(0);
    expect(saved).toBeUndefined();
  });

  it.each([
    ['a result', resultWith()],
    ['nothing', ''],
  ])('keeps the exit status of a failed launch that printed %s', (_, out) => {
    const { exitCode } = runLaunch(flags, statusWith([]), 'repo', printing(out, 3));
    expect(exitCode).toBe(3);
  });
});
