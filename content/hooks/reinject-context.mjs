#!/usr/bin/env node
// SessionStart(compact) hook: re-inject the session's starting context after context compaction.
import { spawnSync } from 'node:child_process';
import {
  LW_COMMAND,
  LW_PATH,
  MAX_BUFFER,
  USER_MESSAGES_RULES,
  allow,
  contextArgs,
  exitIfHooksOff,
  failOpen,
  loopwrightDir,
  readState,
  readStdinJson,
  worktreeId,
} from './lib.mjs';

// Bytes, which also covers a limit counted in characters.
// https://code.claude.com/docs/en/hooks.md: hook output over 10,000 characters is cut to a short preview.
// https://learn.chatgpt.com/docs/hooks.md: Codex limits it to about 2,500 tokens, about 4 bytes each.
const LIMIT = 10_000;

/** `context` and the `closing` line, the context cut at a line end when both do not fit; `args` print it in full. */
function fitted(context, closing, args) {
  const whole = `${context}\n\n${closing}`;
  if (Buffer.byteLength(whole) < LIMIT) return whole;
  const cut = `The starting context does not fit the hook limit and is cut here: run ${LW_COMMAND} ${args.join(' ')} for the rest.`;
  let room = LIMIT - Buffer.byteLength(`\n${cut}\n${closing}\n`);
  const kept = [];
  for (const line of context.split('\n')) {
    room -= Buffer.byteLength(line) + 1;
    if (room < 0) break;
    kept.push(line);
  }
  return [...kept, '', cut, closing].join('\n');
}

exitIfHooksOff();

try {
  const tool = process.argv.includes('--tool') ? process.argv[process.argv.indexOf('--tool') + 1] : 'claude';
  const input = await readStdinJson();
  const cwd = input.project_path || input.cwd || process.cwd();
  const dir = loopwrightDir(cwd);
  if (!dir) allow();
  if (!readState(dir, worktreeId(cwd))) allow();
  const args = contextArgs(input);
  if (!args) allow();

  // Run through the state tool, which alone picks the slice.
  const r = spawnSync(process.execPath, [LW_PATH, ...args], { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (r.status !== 0) throw new Error(r.error?.message ?? r.stderr);
  const out = fitted(
    r.stdout.trimEnd(),
    `Write every message to the user by ${USER_MESSAGES_RULES}; read it again before your next one.`,
    args,
  );

  if (tool === 'codex') {
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: out } }) + '\n',
    );
  } else {
    process.stdout.write(out + '\n');
  }
  allow();
} catch (err) {
  failOpen(err);
}
