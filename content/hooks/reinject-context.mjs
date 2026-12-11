#!/usr/bin/env node
// SessionStart(compact) hook: re-inject the active task summary after context compaction.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CODEX_REVIEW_WAIT,
  CODEX_REVIEW_WAIT_NOTE,
  ICON_PREFIX,
  USER_MESSAGES_RULES,
  allow,
  exitIfHooksOff,
  failOpen,
  loopwrightDir,
  readState,
  readStdinJson,
  settingValue,
  worktreeId,
} from './lib.mjs';

const NEXT = {
  plan: 'Continue /loopwright-plan: finish the assumption ledger and confirm the tier.',
  test: 'Continue /loopwright-test.',
  build: 'Continue /loopwright-build; locked tests must not be edited.',
  review: 'Continue /loopwright-review.',
  done: 'Run /loopwright-done.',
};

function headingAt(lines, name) {
  const heading = new RegExp(`^#{1,6}\\s*${ICON_PREFIX}${name}\\b`, 'i');
  return lines.findIndex((l) => heading.test(l.trim()));
}

function goalParagraph(text) {
  const lines = text.split(/\r?\n/);
  const i = headingAt(lines, 'goal');
  if (i === -1) return [];
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (/^#{1,6}\s/.test(l)) break;
    if (l.trim() === '') {
      if (out.length) break;
      continue;
    }
    out.push(l);
  }
  return out;
}

// First non-empty line under `## Root cause`; one line keeps the 40-line cap for the decisions.
function rootCauseLine(text) {
  const lines = text.split(/\r?\n/);
  const i = headingAt(lines, 'root cause');
  if (i === -1) return null;
  for (const l of lines.slice(i + 1)) {
    if (/^#{1,6}\s/.test(l)) return null;
    if (l.trim() !== '') return l;
  }
  return null;
}

exitIfHooksOff();

try {
  const tool = process.argv.includes('--tool') ? process.argv[process.argv.indexOf('--tool') + 1] : 'claude';
  const input = await readStdinJson();
  const cwd = input.project_path || input.cwd || process.cwd();
  const dir = loopwrightDir(cwd);
  if (!dir) allow();
  const state = readState(dir, worktreeId(cwd));
  if (!state) allow();

  const lines = [`loopwright: active task ${state.task}`];
  const file = join(dir, String(state.task));
  if (existsSync(file)) {
    const text = readFileSync(file, 'utf8');
    const fix = settingValue(text, 'kind') === 'fix';
    if (fix) lines.push('kind: fix');
    lines.push(...goalParagraph(text));
    const root = fix ? rootCauseLine(text) : null;
    if (root) lines.push(`Root cause: ${root.trim()}`);
    lines.push(`Stage: ${state.stage}`);
    lines.push(...text.split(/\r?\n/).filter((l) => l.startsWith('- D')));
  } else {
    lines.push(`Stage: ${state.stage}`);
  }
  const wait =
    state.awaitingUser === CODEX_REVIEW_WAIT
      ? `${CODEX_REVIEW_WAIT_NOTE} Then read the result from the task output; if the notice was lost, check whether the codex-review result is in the background task output, then run lw.mjs resume.`
      : `Waiting on the user: ${state.awaitingUser} — do not proceed until they answer; then run lw.mjs resume.`;
  const closing = [
    `Write every message to the user by ${USER_MESSAGES_RULES}; read it again before your next one.`,
    state.awaitingUser ? wait : (NEXT[state.stage] ?? NEXT.plan),
  ];
  const out = [...lines.slice(0, 40 - closing.length), ...closing].join('\n');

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
