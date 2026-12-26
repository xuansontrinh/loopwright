// loopwright's protections in a pi session. The hook scripts make every decision; this only connects them to pi's events:
// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { changedFile } from './changed-file.mjs';

const CLAIM = 'loopwright:active-copy';
// An install puts the place of its own hooks here.
const HOOKS = new URL('../hooks/', import.meta.url);

/** Runs a hook script on `input`; rejects when it crashes or cannot start. */
function runHook(script, input, role) {
  const path = fileURLToPath(new URL(script, HOOKS));
  const env = role ? { ...process.env, LOOPWRIGHT_ROLE: role } : process.env;
  return new Promise((resolve, reject) => {
    // Not process.execPath: in a compiled pi that is pi itself.
    const child = execFile('node', [path, '--tool', 'pi'], { env, windowsHide: true }, (error, stdout, stderr) => {
      if (error && error.code !== 2) reject(error);
      else resolve({ blocked: Boolean(error), stdout: stdout.trim(), stderr: stderr.trim() });
    });
    // A script that ends before it reads its input breaks the pipe; its exit code already tells what happened.
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(input));
  });
}

/** Connects the protections to a pi session; `role` is the helper's role, none in a main session. */
export default function protect(pi, role) {
  let active = false;

  // pi may load a global and a repo copy. They settle it at the start of the session, not while loading: pi can load a
  // copy that never gets a session.
  pi.on('session_start', () => {
    if (active) return;
    const claim = { taken: false };
    pi.events.emit(CLAIM, claim);
    active = !claim.taken;
    if (!active) return;
    pi.events.on(CLAIM, (other) => void (other.taken = true));

    // The skills read the answer in bash, which inherits pi's environment. An extension that starts helpers answers at once:
    // https://github.com/xuansontrinh/pi-extensions/blob/main/subagents/README.md (Require Pi extensions)
    process.env.LOOPWRIGHT_PI = 'helpers-unconfirmed';
    const respond = ({ agentExtensions }) => {
      if (agentExtensions === true) process.env.LOOPWRIGHT_PI = 'helpers-protected';
    };
    pi.events.emit('subagents:capabilities', { respond });
  });

  // A reload may no longer find loopwright, while pi's environment stays.
  pi.on('session_shutdown', () => void delete process.env.LOOPWRIGHT_PI);

  /** Answers `event` with `answer`. A failure becomes a warning: pi would block an edit whose handler throws. */
  function connect(event, protection, answer) {
    pi.on(event, async (data, ctx) => {
      if (!active) return;
      // Read before waiting: ctx throws once the session is replaced.
      const { cwd, hasUI, ui } = ctx;
      const warn = (text) => (hasUI ? ui.notify(text, 'warning') : console.error(text));
      const run = async (script, input) => {
        const result = await runHook(script, { cwd, ...input }, role);
        if (!result.blocked && result.stderr) warn(result.stderr);
        return result;
      };
      try {
        return await answer(data, run, cwd);
      } catch (error) {
        warn(`loopwright: ${protection} failed and was skipped. ${error.message}`);
      }
    });
  }

  connect('tool_call', 'the locked-test guard', async ({ toolName, input }, run, cwd) => {
    if (toolName !== 'edit' && toolName !== 'write') return;
    const { blocked, stderr } = await run('guard-locked-tests.mjs', {
      tool_name: toolName,
      tool_input: { file_path: changedFile(toolName, input.path, cwd) },
    });
    if (blocked) return { block: true, reason: stderr };
  });

  connect('agent_before_settle', 'the stop gate', async (event, run) => {
    // Another extension already keeps the run going, or it failed, and going on would only repeat the error.
    if (event.continue || event.outcome !== 'completed') return;
    const { blocked, stderr } = await run('stop-gate.mjs');
    if (!blocked) return;
    const reason = { type: 'custom_message', customType: 'loopwright', content: stderr, display: true };
    return { entries: [...event.entries, reason], continue: true };
  });

  // Added to each request instead of saved with pi.sendMessage, which at the end of a run would start the model again.
  // Going by the summary in the request also restores the context after a reload or in a resumed session.
  let restored = {};
  connect('context', 'context restore', async ({ messages }, run) => {
    const at = messages.findLastIndex((message) => message.role === 'compactionSummary');
    if (at === -1) return;
    const { timestamp } = messages[at];
    if (restored.timestamp !== timestamp) {
      restored = { timestamp };
      restored.content = (await run('reinject-context.mjs')).stdout;
    }
    if (!restored.content) return;
    const message = { role: 'custom', customType: 'loopwright', display: false, ...restored };
    return { messages: messages.toSpliced(at + 1, 0, message) };
  });
}
