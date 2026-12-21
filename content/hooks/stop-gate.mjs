#!/usr/bin/env node
// Stop hook: block stopping in build/review without a passing review for the current code.
import {
  allow,
  exitIfHooksOff,
  deny,
  failOpen,
  fingerprint,
  loopwrightDir,
  readState,
  readStdinJson,
  worktreeId,
  writeState,
} from './lib.mjs';

const CAP = 3;
const ROLE_AGENTS = new Set(['implementer', 'tester', 'reviewer', 'scout'].map((role) => `loopwright-${role}`));
const toolAt = process.argv.indexOf('--tool');
const onClaude = toolAt !== -1 && process.argv[toolAt + 1] === 'claude';

exitIfHooksOff();

try {
  const input = await readStdinJson();
  const cwd = input.project_path || input.cwd || process.cwd();
  const dir = loopwrightDir(cwd);
  if (!dir) allow();
  const id = worktreeId(cwd);
  const state = readState(dir, id);
  if (!state || (state.stage !== 'build' && state.stage !== 'review')) allow();
  // The agent is ending its turn to let the user decide; blocking would push it past the human gate.
  if (state.awaitingUser) allow();
  // A backgrounded subagent (e.g. the reviewer) is still working: the turn ends to wait for it, not to quit.
  // Claude re-invokes the agent when it finishes, and that Stop carries no running tasks, so the gate applies then.
  if (Array.isArray(input.background_tasks) && input.background_tasks.some((t) => t && t.status === 'running')) allow();
  // A Claude Code session started as one of loopwright's roles (`claude -p --agent loopwright-implementer`) is a
  // delegated worker: none of them records the passing verdict that satisfies this gate (the main thread does), so
  // blocking it only spends the main session's retries. Any other agent name, such as a user's own main agent, stays gated.
  // Claude Code puts the --agent name in every hook's `agent_type`: https://code.claude.com/docs/en/hooks (Common input fields)
  if (onClaude && ROLE_AGENTS.has(input.agent_type)) allow();

  const v = state.verdict;
  if (v && v.pass === true && v.fingerprint === fingerprint(cwd, state.baseCommit)) allow();

  const blocks = Number(state.stopBlocks) || 0;
  if (blocks >= CAP) {
    process.stderr.write('loopwright: stop-gate limit reached; review gate NOT satisfied.\n');
    allow();
  }
  state.stopBlocks = blocks + 1;
  (state.history ??= []).push({
    event: 'stop-blocked',
    detail: String(state.stopBlocks),
    at: new Date().toISOString(),
  });
  writeState(dir, id, state);
  deny(
    'Stop',
    'loopwright: no passing review for the current code. Run /loopwright-review (or finish the fix loop) before stopping.',
  );
} catch (err) {
  failOpen(err);
}
