#!/usr/bin/env node
// Checks loopwright in the real pi: installs it into a temp home, runs pi with a subagent extension and a scripted
// model, and reports each check as passed or failed. Maintainer tool; not shipped in the package.
//
// Usage: npm run check:pi -- --subagents <path to the subagent extension>
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { json } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { cliCommand, cliSync } from '../content/hooks/lib.mjs';

const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const LOCKED = 't.test.js';
const LOCKED_TEXT = 'original\n';
const CONTEXT_WINDOW = 100_000;
const PI_TIMEOUT = 60_000;

/** Runs a node script to its end and returns its output. */
function node(cwd, env, args, input) {
  const r = spawnSync(process.execPath, args, { cwd, env, input, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${args.join(' ')} failed: ${(r.stderr || r.error?.message) ?? r.signal}`);
  return r.stdout;
}

/**
 * A model whose replies are set for each run: `replies.main` for the main session, `replies.helper` for a helper. A reply
 * holds a tool `call` or nothing, and may claim to have used a number of `tokens`. After the last one it says "Done.".
 */
async function scriptedModel() {
  let run;
  const server = createServer(async (request, response) => {
    const { model, messages } = await json(request);
    run.requests[model].push(messages.map(({ content }) => textOf(content)).join('\n'));
    const { call, tokens = 100 } = run.replies[model]?.shift() ?? {};
    const [name, input] = call ?? [];
    const delta = call
      ? { tool_calls: [{ index: 0, id: 'call', function: { name, arguments: JSON.stringify(input) } }] }
      : { content: 'Done.' };
    const usage = { prompt_tokens: tokens, completion_tokens: 1, total_tokens: tokens + 1 };
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const chunk of [
      { choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason: null }] },
      { choices: [{ index: 0, delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }], usage },
    ])
      response.write(`data: ${JSON.stringify({ id: 'scripted', ...chunk })}\n\n`);
    response.end('data: [DONE]\n\n');
  });
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    /** Starts a run; the text of each request it makes is added to the result. */
    script(replies) {
      run = { replies: structuredClone(replies), requests: { main: [], helper: [] } };
      return run.requests;
    },
    close: () => void server.close().closeAllConnections(),
  };
}

const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n');

const occurrences = (whole, part) => (whole ?? '').split(part).length - 1;

/** Installs loopwright into a home folder inside `root` and returns what the checks need to run pi there. */
function setUp(root, model, extension) {
  const [home, temp] = [join(root, 'home'), join(root, 'temp')];
  const agentDir = join(home, '.pi/agent');
  for (const dir of [agentDir, temp]) mkdirSync(dir, { recursive: true });
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    // The subagent extension builds its launcher there on Windows.
    LOCALAPPDATA: join(home, 'AppData/Local'),
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
    // https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/environment-variables.md (Pi Process Configuration)
    PI_OFFLINE: '1',
    NO_PROXY: '127.0.0.1',
    no_proxy: '127.0.0.1',
  };
  // They point to folders of the user, or switch the protections off.
  const inherited = ['PI_CODING_AGENT_DIR', 'PI_CODING_AGENT_SESSION_DIR', 'CODEX_HOME'];
  for (const name of [...inherited, 'LOOPWRIGHT_HOOKS', 'LOOPWRIGHT_ROLE', 'LOOPWRIGHT_PI']) delete env[name];

  // https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/models-configuration.md
  const provider = {
    baseUrl: model.url,
    api: 'openai-completions',
    apiKey: 'none',
    models: ['main', 'helper'].map((id) => ({ id, contextWindow: CONTEXT_WINDOW })),
  };
  writeFileSync(join(agentDir, 'models.json'), JSON.stringify({ providers: { scripted: provider } }));
  // https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/settings.md (Compaction)
  writeFileSync(join(agentDir, 'settings.json'), JSON.stringify({ compaction: { keepRecentTokens: 1 } }));
  node(root, env, [CLI, 'init', '--global', '--force']);

  const lw = (repo, args, input) => node(repo, env, [join(home, '.config/loopwright/hooks/lw.mjs'), ...args], input);

  return {
    home,
    lw,
    installInto: (repo) => node(repo, env, [CLI, 'init', '--force']),

    /** A repository with a locked test and its task at `stage` (test or build). */
    taskRepo(name, stage) {
      const repo = join(root, name);
      mkdirSync(repo);
      writeFileSync(join(repo, LOCKED), LOCKED_TEXT);
      const git = (...args) => {
        const r = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
        if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr ?? r.error.message}`);
      };
      git('init', '-q');
      git('add', '-A');
      git('-c', 'user.name=check-pi', '-c', 'user.email=check-pi@example.com', 'commit', '-q', '-m', 'init');
      lw(repo, ['start', 'tasks/check.md'], 'Check loopwright in pi\n');
      lw(repo, ['stage', 'test']);
      lw(repo, ['lock', LOCKED]);
      if (stage === 'build') lw(repo, ['stage', 'build']);
      return repo;
    },

    /** Runs pi on `prompts` in `repo` and returns the requests the model got. */
    async pi(repo, prompts, replies, options = []) {
      const requests = model.script(replies);
      const args = ['--print', '--model', 'scripted/main', '--extension', extension, ...options, ...prompts];
      const [command, argv, shell] = cliCommand('pi', args);
      const log = openSync(`${repo}.log`, 'w');
      // Not a pipe: a process that pi leaves behind would keep it open.
      const stdio = ['ignore', log, log];
      const child = spawn(command, argv, { ...shell, cwd: repo, env, stdio, timeout: PI_TIMEOUT });
      const [code, signal] = await new Promise((done, fail) =>
        child.once('error', fail).once('exit', (...end) => done(end)),
      ).finally(() => closeSync(log));
      assert.ok(code === 0, signal ? `pi was stopped after ${PI_TIMEOUT / 1000} s` : `pi exited with ${code}`);
      return requests;
    },
  };
}

const EDITS = [
  { call: ['edit', { path: LOCKED, edits: [{ oldText: 'original', newText: 'changed' }] }] },
  { call: ['write', { path: LOCKED, content: 'changed\n' }] },
];

function assertBlocked(repo, request) {
  assert.ok(readFileSync(join(repo, LOCKED), 'utf8') === LOCKED_TEXT, 'the locked test changed');
  assert.ok(occurrences(request, 'is a locked acceptance test') === 2, 'the guard did not answer both edits');
}

/** Fills the context, so that pi compacts it before the second prompt. */
const COMPACTED = [['Start.', 'Go on.'], { main: [{ tokens: CONTEXT_WINDOW }] }];

function assertRestored({ lw }, repo, { main }) {
  const context = lw(repo, ['context', 'main']).trim();
  const held = occurrences(main.at(-1), context);
  assert.ok(held === 1, `the request after compaction held the starting context ${held} times, not once`);
}

const CHECKS = {
  async 'loads in pi and confirms protected helpers'(setup) {
    const repo = setup.taskRepo('loads', 'test');
    const { main } = await setup.pi(repo, ['/skill:loopwright-flow'], {
      main: [{ call: ['bash', { command: 'echo "$LOOPWRIGHT_PI"' }] }],
    });
    const skill = readFileSync(join(setup.home, '.agents/skills/loopwright-flow/SKILL.md'), 'utf8');
    const [heading] = /^# .+$/m.exec(skill);
    assert.ok(main[0]?.includes(heading), 'the flow skill did not reach the model');
    assert.match(main[1] ?? '', /helpers-protected/, 'the extension did not confirm protected helpers');
  },

  async 'blocks edits of a locked test in the main session'(setup) {
    const repo = setup.taskRepo('main-session', 'build');
    const { main } = await setup.pi(repo, ['Start.'], { main: EDITS });
    assertBlocked(repo, main[EDITS.length]);
  },

  async 'blocks edits of a locked test in a helper'(setup) {
    const repo = setup.taskRepo('helper', 'build');
    const task = { agent: 'loopwright-implementer', task: 'Edit the test.', model: 'scripted/helper' };
    const { helper } = await setup.pi(repo, ['Start.'], { main: [{ call: ['subagent', task] }], helper: EDITS });
    assertBlocked(repo, helper[EDITS.length]);
  },

  async 'stop gate keeps an unreviewed Build going 3 times'(setup) {
    const { main } = await setup.pi(setup.taskRepo('stop-gate', 'build'), ['Start.'], {});
    const reasons = main.map((request) => occurrences(request, 'no passing review for the current code'));
    assert.ok(reasons.join() === '0,1,2,3', `${main.length} model calls, not 4 that each hold the reason once more`);
  },

  async 'context restore after compaction'(setup) {
    const repo = setup.taskRepo('context', 'test');
    assertRestored(setup, repo, await setup.pi(repo, ...COMPACTED));
  },

  async 'two copies, global and repo, act as one'(setup) {
    const repo = setup.taskRepo('two-copies', 'test');
    setup.installInto(repo);
    // Each copy asks on this channel whether another one is active already.
    const [probe, claims] = [`${repo}-probe.mjs`, `${repo}-claims`];
    writeFileSync(
      probe,
      `import { appendFileSync } from 'node:fs';
export default (pi) => pi.events.on('loopwright:active-copy', (claim) =>
  queueMicrotask(() => appendFileSync(${JSON.stringify(claims)}, claim.taken + ' ')));
`,
    );
    const requests = await setup.pi(repo, ...COMPACTED, ['--approve', '--extension', probe]);
    const taken = existsSync(claims) ? readFileSync(claims, 'utf8').trim() : 'nothing';
    assert.ok(taken === 'false true', `the copies found ${taken}, not one copy active and the other not`);
    assertRestored(setup, repo, requests);
  },
};

async function main() {
  const { values } = parseArgs({ options: { subagents: { type: 'string' } } });
  if (!values.subagents) throw new Error('name the subagent extension: --subagents <path>');
  const extension = resolve(values.subagents);
  if (!existsSync(extension)) throw new Error(`no subagent extension at ${extension}`);
  const version = cliSync(process.cwd(), 'pi', ['--version']);
  if (version.error?.code === 'ENOENT') throw new Error('pi is not installed: no pi on PATH');
  if (version.status !== 0) throw new Error(`pi --version failed: ${version.stderr || version.error?.message}`);
  console.log(`pi ${version.stdout.trim()}`);

  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'loopwright-check-pi-')));
  const model = await scriptedModel();
  try {
    const setup = setUp(root, model, extension);
    for (const [name, check] of Object.entries(CHECKS)) {
      try {
        await check(setup);
        console.log(`passed  ${name}`);
      } catch (error) {
        process.exitCode = 1;
        console.log(`failed  ${name}: ${error.message}`);
      }
    }
  } finally {
    model.close();
    if (process.exitCode) console.log(`pi's output is in ${root}`);
    else rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().catch((error) => {
  console.error(`check-pi: ${error.message}`);
  process.exitCode = 1;
});
