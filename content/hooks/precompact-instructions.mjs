#!/usr/bin/env node
// PreCompact hook (Claude Code only): tell compaction what the summary must keep while a task is active.
// https://code.claude.com/docs/en/hooks.md (PreCompact output): exit 0 with stdout uses the stdout as instructions for the compaction summary.
import {
  CODEX_REVIEW_WAIT,
  CODEX_REVIEW_WAIT_NOTE,
  LW_COMMAND,
  USER_MESSAGES_RULES,
  allow,
  contextArgs,
  exitIfHooksOff,
  failOpen,
  loopwrightDir,
  openWait,
  readState,
  readStdinJson,
  worktreeId,
} from './lib.mjs';

exitIfHooksOff();

try {
  const input = await readStdinJson();
  const cwd = input.project_path || input.cwd || process.cwd();
  const dir = loopwrightDir(cwd);
  if (!dir) allow();
  const state = readState(dir, worktreeId(cwd));
  if (!state) allow();

  const lines = [`loopwright task in progress: ${state.task} (stage: ${state.stage}).`];
  const { awaitingUser: wait = state.awaitingUser, answered, during } = openWait(state);
  if (wait === CODEX_REVIEW_WAIT) lines.push(CODEX_REVIEW_WAIT_NOTE);
  else if (wait && !answered) lines.push(`Waiting on the user: ${wait}`);
  if (during.length) lines.push(`Interrupted by: ${during.map((w) => w.awaitingUser).join(', then ')}`);
  lines.push(
    'Keep in the summary, word for word where it is a quote:',
    '- the task file path and the stage;',
    '- any question the user has not answered yet, with its options;',
    '- unresolved review findings, verbatim;',
    '- blocked checks not yet run on the host, with their commands;',
    "- the last review round's findings sent to Build, its approach advice and reason, and its undecided findings not yet asked, word for word until the next verdict;",
    '- the implementer report, if a second review pass is still due;',
    '- any user decision that is not yet written in the task file;',
    `- that every message to the user follows ${USER_MESSAGES_RULES}, which is read again after compaction.`,
  );
  const args = contextArgs(input);
  if (args)
    lines.push(
      `After compaction, the starting context is restored; if it is missing or cut, run ${LW_COMMAND} ${args.join(' ')} instead of reading the whole task file.`,
    );
  process.stdout.write(lines.join('\n') + '\n');
  allow();
} catch (err) {
  failOpen(err);
}
