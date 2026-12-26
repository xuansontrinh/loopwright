import { execSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';
import { filesIn } from './pi-install-helpers.js';

const ROOT = resolve(__dirname, '..');
const LIMIT = 60_000;

const CHECKS: [name: string, ...words: RegExp[]][] = [
  ['loading', /\bloads?\b/i],
  ['the locked test in the main session', /locked test/i, /main session/i],
  ['the locked test in a helper', /locked test/i, /helper/i],
  ['the stop gate', /stop gate/i],
  ['context restore', /context restore/i],
  ['two copies', /two copies/i],
];

/** Runs the check from an empty folder; `temp` is its temp dir and `own` holds everything that belongs to the user. */
function checkPi(args: (extension: string) => string[], path: string) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-check-pi-')));
  const [own, temp] = [join(root, 'own'), join(root, 'temp')];
  const [home, cwd, extension] = ['home', 'cwd', 'subagents'].map((name) => join(own, name)) as [
    string,
    string,
    string,
  ];
  for (const dir of [temp, home, cwd, extension]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(extension, 'index.ts'), 'export default () => {};\n');
  const dist = () => readdirSync(join(ROOT, 'dist')).map((name) => [name, statSync(join(ROOT, 'dist', name)).mtimeMs]);
  const userFiles = () => ({ own: filesIn(own), dist: dist() });

  const before = userFiles();
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-pi.mjs'), ...args(extension)], {
    cwd,
    encoding: 'utf8',
    timeout: LIMIT - 5_000,
    // Windows names it Path; of two spellings Node passes on the one that sorts first, PATH:
    // https://nodejs.org/api/child_process.html (introduction, environment variables on Windows)
    env: {
      ...process.env,
      PATH: path,
      HOME: home,
      USERPROFILE: home,
      TMPDIR: temp,
      TEMP: temp,
      TMP: temp,
      PI_CODING_AGENT_DIR: undefined,
      PI_CODING_AGENT_SESSION_DIR: undefined,
      NO_COLOR: '1',
    },
  });
  return { exitCode: r.status, said: r.stdout + r.stderr, before, after: userFiles(), temp: readdirSync(temp) };
}

const PI_CLI = 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js';

// What npm writes on Windows for a global install of pi:
// https://github.com/npm/cmd-shim/blob/v9.0.2/lib/index.js (writeShim_)
const PI_CMD = [
  '@ECHO off',
  'GOTO start',
  ':find_dp0',
  'SET dp0=%~dp0',
  'EXIT /b',
  ':start',
  'SETLOCAL',
  'CALL :find_dp0',
  '',
  'IF EXIST "%dp0%\\node.exe" (',
  '  SET "_prog=%dp0%\\node.exe"',
  ') ELSE (',
  '  SET "_prog=node"',
  ')',
  '',
  `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & set PATHEXT=%PATHEXT:;.JS;=;% & "%_prog%"  "%dp0%\\${PI_CLI.replaceAll('/', '\\')}" %*`,
  '',
].join('\r\n');

/** Puts pi into the folder `bin` the way npm does: a link, or on Windows a .cmd file next to a script for sh. */
function linkPi(bin: string): void {
  if (process.platform !== 'win32') return symlinkSync(PI_CLI, join(bin, 'pi'));
  writeFileSync(join(bin, 'pi.cmd'), PI_CMD);
  writeFileSync(join(bin, 'pi'), `#!/bin/sh\nexec node "$(dirname "$0")/${PI_CLI}" "$@"\n`);
}

/** A pi that saves a session, as the real one does, and then ends without doing anything; `started` exists once it ran. */
function idlePi(exit: number) {
  const bin = mkdtempSync(join(tmpdir(), 'lw-idle-pi-'));
  const started = join(bin, 'started');
  const cli = join(bin, PI_CLI);
  mkdirSync(dirname(cli), { recursive: true });
  writeFileSync(
    cli,
    `#!/usr/bin/env node
const { mkdirSync, writeFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');
const argv = process.argv.slice(2);
if (/^(--version|-v)$/.test(argv[0])) console.log('1.11.0');
else {
  const flag = argv.indexOf('--agent-dir');
  const agentDir = flag < 0 ? (process.env.PI_CODING_AGENT_DIR ?? join(homedir(), '.pi/agent')) : argv[flag + 1];
  mkdirSync(join(agentDir, 'sessions'), { recursive: true });
  writeFileSync(join(agentDir, 'sessions', process.pid + '.jsonl'), process.cwd());
  writeFileSync(${JSON.stringify(started)}, '');
  process.exitCode = ${exit};
}
`,
  );
  chmodSync(cli, 0o755);
  linkPi(bin);
  const path = `${bin}${delimiter}${process.env['PATH']}`;
  // A stand-in that cannot start would make every check fail for the wrong reason.
  expect(execSync('pi --version', { encoding: 'utf8', env: { ...process.env, PATH: path } }).trim()).toBe('1.11.0');
  return { path, started };
}

/** The PATH without the folders that hold a pi. */
const pathWithoutPi = () =>
  process.env['PATH']!.split(delimiter)
    .filter((dir) => !['pi', 'pi.cmd', 'pi.exe'].some((name) => existsSync(join(dir, name))))
    .join(delimiter);

const withExtension = (extension: string) => ['--subagents', extension];

describe('the check with the real pi', () => {
  it('runs as npm run check:pi', () => {
    const { scripts } = JSON.parse(readRepoFile('package.json'));
    expect(scripts).toHaveProperty('check:pi', expect.stringContaining('node scripts/check-pi.mjs'));
  });

  it.each([0, 1])(
    'reports every check as failed and writes only to its temp folder when pi does nothing and exits %i',
    (exit) => {
      const pi = idlePi(exit);
      const { exitCode, said, before, after, temp } = checkPi(withExtension, pi.path);
      for (const [name, ...words] of CHECKS) {
        const reported = lines(said, ...words, /\b(passed|failed)\b/i);
        expect(reported.length, `${name}\n${said}`).toBeGreaterThan(0);
        for (const line of reported) expect(line, name).toMatch(/\bfailed\b/i);
      }
      expect(existsSync(pi.started), 'the check started pi').toBe(true);
      expect(exitCode).toBe(1);
      expect(after).toEqual(before);
      expect(temp.length).toBeLessThan(2);
    },
    LIMIT,
  );

  it.each([
    ['pi is not installed', withExtension, pathWithoutPi, /\bpi\b.*(not found|not installed|PATH)/i],
    [
      'the subagent extension is not at the given path',
      (extension: string) => ['--subagents', `${extension}-gone`],
      () => idlePi(0).path,
      /subagents-gone/,
    ],
    ['no subagent extension is given', () => [], () => idlePi(0).path, /--subagents/],
  ])('stops with a clear message when %s', (_case, args, path, message) => {
    const { exitCode, said, before, after, temp } = checkPi(args, path());
    expect(said).toMatch(message);
    expect(said).not.toMatch(/^\s+at /m);
    expect(exitCode).toBe(1);
    expect(after).toEqual(before);
    expect(temp).toEqual([]);
  });
});
