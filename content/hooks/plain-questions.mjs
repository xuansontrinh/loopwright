#!/usr/bin/env node
// PreToolUse hook (Claude Code only): send an AskUserQuestion back for a rewrite when it holds a bare task id;
// while loopwright waits for the user, save the question that is let through for the starting context.
// https://code.claude.com/docs/en/hooks.md (PreToolUse): tool_input.questions[] has question, header, options[].label and .description.
import { join } from 'node:path';
import {
  USER_MESSAGES_RULES,
  allow,
  deny,
  exitIfHooksOff,
  failOpen,
  loopwrightDir,
  readState,
  readStdinJson,
  worktreeId,
  writeState,
} from './lib.mjs';
import { ROUND_SCOPE } from './task-file.mjs';
import { readTaskText } from './task-folder.mjs';

// Two denials in a row, then the question goes through, so a stubborn one never loops.
const CAP = 2;
// Text after a plain description: in brackets, parentheses or backticks.
const LABELLED = /\([^)]*\)|\[[^\]]*\]|`[^`]*`/g;

exitIfHooksOff();

try {
  // Unreadable input is not this hook's to report.
  const input = await readStdinJson().catch(() => allow());
  if (input.tool_name !== 'AskUserQuestion') allow();
  const cwd = input.cwd || process.cwd();
  const dir = loopwrightDir(cwd);
  if (!dir) allow();
  const id = worktreeId(cwd);
  const state = readState(dir, id);
  if (!state?.task) allow();

  // Only ids this task defines, so `S3` in a question about Amazon S3 passes.
  const defined = [
    ...readTaskText(join(dir, state.task)).matchAll(
      new RegExp(`^\\s*- (?:${ROUND_SCOPE} (?=R\\d))?((?:AC|[ADSRUW])\\d+)\\b`, 'gm'),
    ),
  ];
  const ids = defined.length ? new RegExp(`\\b(?:${defined.map((m) => m[1]).join('|')})\\b`, 'g') : null;

  const questions = input.tool_input?.questions ?? [];
  const texts = questions.flatMap((q) => [
    q.question,
    q.header,
    ...(q.options ?? []).flatMap((o) => [o.label, o.description]),
  ]);
  const found = [];
  for (const text of texts) {
    if (typeof text !== 'string') continue;
    const bare = text.replace(LABELLED, ' ');
    const terms = [...new Set([...(ids ? bare.matchAll(ids) : [])].map((m) => m[0]))];
    if (terms.length) found.push(`- "${text}": ${terms.join(', ')}`);
  }

  const blocks = Number(state.questionBlocks) || 0;
  if (found.length === 0 || blocks >= CAP) {
    if (blocks || state.awaitingUser) {
      delete state.questionBlocks;
      if (state.awaitingUser) {
        state.question = questions;
        // One wait can hold several questions, and a saved answer settles only the ones before this.
        delete state.answered;
      }
      writeState(dir, id, state);
    }
    allow();
  }
  state.questionBlocks = blocks + 1;
  writeState(dir, id, state);
  deny(
    'PreToolUse',
    [
      'loopwright: this question was not shown because it names task ids without a plain description:',
      ...found,
      `Rewrite it so each id is described in plain words first and the id is only a bracketed pointer, as in ${USER_MESSAGES_RULES}. A short header or option label works the same way: put the id in brackets after a plain word ("Design (A1)", not "A1 design"). Then ask again.`,
    ].join('\n'),
  );
} catch (err) {
  failOpen(err);
}
