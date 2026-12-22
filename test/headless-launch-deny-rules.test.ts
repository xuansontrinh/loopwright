import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

function runLaunch(flags: string[], status: { out: string; exit?: number }, rootName = 'repo') {
  const dir = mkdtempSync(join(tmpdir(), 'lw-launch-'));
  const root = join(dir, rootName);
  const argsFile = join(dir, 'claude-args.json');
  mkdirSync(root);
  writeFileSync(join(dir, 'launch.sh'), launch);
  writeFileSync(
    join(dir, 'lw.mjs'),
    'process.stdout.write(process.env.STATUS_OUT); process.exitCode = Number(process.env.STATUS_EXIT);\n',
  );
  writeFileSync(
    join(dir, 'claude'),
    "#!/usr/bin/env node\nrequire('node:fs').writeFileSync(process.env.CLAUDE_ARGS, JSON.stringify(process.argv.slice(2)));\n",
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
    },
  });
  const args: string[] | undefined = existsSync(argsFile) ? readJson(argsFile) : undefined;
  return { root, args, exitCode: run.status, stderr: run.stderr };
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
