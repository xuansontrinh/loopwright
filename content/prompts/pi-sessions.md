# loopwright in a pi session

For the main thread in a pi session: how to do the steps that depend on the tool. A helper is a `loopwright-<role>` subagent.

## Check the protections

Once per conversation, before the first helper at the latest, run `echo "$LOOPWRIGHT_PI"`:

- Not set → loopwright's protections are off in this session. Warn the user once: "loopwright's protections are not loaded, so nothing stops the implementer from editing the locked tests, nothing keeps the agent from stopping with work unfinished (stop gate), and a shortened conversation loses track of the task (context restore)." Continue unless the user objects. Name the possible causes, each with its fix, after which pi has to be started again:
  - pi was not started in the repository's top folder, the only place where a repo install protects → start it there.
  - The project is not trusted in pi → `/trust`. Name this one only when these skills come from a global install (`~/.config/loopwright`) and the repository has its own install: without trust, pi does not load a repo install's skills either.
  - The protections are not installed, or loopwright was installed with `--no-hook` → `npx loopwright init` without `--no-hook`, and with `--global` for a global install.
- Not set, or `helpers-unconfirmed` → nothing confirms that helpers load their protections. Before the first helper, ask the user whether to go on with unprotected helpers: go on, and nothing stops a helper from editing the locked tests; or stop, fix the cause and start pi again. Recommend to stop. The fix to name: not set → the one above that fits; `helpers-unconfirmed` → update the extension that starts helpers, or install one that loads an agent file's `extensions`.
- `helpers-protected` → both are on; say nothing.

With an active task, the question about unprotected helpers needs a wait, or the stop gate pushes you on:

1. Before the question, run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "unprotected helpers"`, but not again when `awaitingUser` in `node "{{LW_HOME}}/hooks/lw.mjs" status` is already that (an earlier session ended before the wait did).
2. The user goes on → run `node "{{LW_HOME}}/hooks/lw.mjs" resume`.
3. The user stops → say how to fix the cause and end the turn without `resume`: the wait stays open. Run `resume` once the check prints `helpers-protected` or the user decides to go on after all, and only while `awaitingUser` is still that wait.

When `resume` prints an `awaitingUser`, the interrupted question is open again: ask it again with the options `context main` prints.

## Start a helper

- Start `loopwright-<role>` by its name with whatever tool the session has for starting a named helper, give it the prompt the step describes, and wait for its result.
- The session has no tool for that → stop before the first helper, and never do its work in this thread. Tell the user to install an extension that starts helpers, such as `subagents` from https://github.com/xuansontrinh/pi-extensions, and to start pi again. With an active task, run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "a helper could not start"` before you end the turn (not again when `awaitingUser` is already that), so the stop gate does not push you on. The wait stays open until a session has such a tool: run `resume` there, then start the helper.
- Several helpers in parallel: start them at once, in one call when the tool takes several, and wait for all results.
- Model: `node "{{LW_HOME}}/hooks/lw.mjs" model <role> --tool pi` prints it. When it names none, pass no model, so the helper uses the main session's model.
- Effort: the one the step passes on Claude Code. An extension may call it thinking level.
- Pass model and effort with each start, but only when the tool takes them. When it rejects one, start the helper again without it.

## Talk to the user

- A question: numbered plain-text options, your recommendation first, then end the turn.
- A skill for the user to run, written `/loopwright-<name>` or `$loopwright-<name>` in the skills: `/skill:loopwright-<name>`.
- A fresh session: `/new`, then `/skill:loopwright-flow`.
- Start command for another worktree: `cd <path> && pi '/skill:loopwright-flow'`.
