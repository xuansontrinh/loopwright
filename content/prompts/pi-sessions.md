# loopwright in a pi session

For the main thread in a pi session: how to do the steps that depend on the tool. A helper is a `loopwright-<role>` subagent.

## Check the protections

Once per conversation, before the first helper at the latest, run `echo "$LOOPWRIGHT_PI"`:

- Not set → loopwright's protections are off in this session. Warn the user once: "loopwright's protections are not loaded, so nothing stops the implementer from editing the locked tests, nothing keeps the agent from stopping with work unfinished (stop gate), and a shortened conversation loses track of the task (context restore)." Name the possible causes: pi was not started in the repository's top folder, the project is not trusted in pi, or loopwright is not installed (`npx loopwright init`). After a fix, pi has to be started again. Continue unless the user objects.
- Not set, or `helpers-unconfirmed` → nothing confirms that helpers load their protections. Before the first helper, ask the user whether to go on with unprotected helpers: go on, and nothing stops a helper from editing the locked tests; or stop, and update or install the extension that starts helpers. Recommend to stop.
- `helpers-protected` → both are on; say nothing.

With an active task, run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "unprotected helpers"` before that question and `node "{{LW_HOME}}/hooks/lw.mjs" resume` after the answer. When `resume` prints an `awaitingUser`, the interrupted question is open again: ask it again with the options `context main` prints.

## Start a helper

- Start `loopwright-<role>` by its name with whatever tool the session has for starting a named helper, give it the prompt the step describes, and wait for its result.
- The session has no tool for that → stop before the first helper, and never do its work in this thread. Tell the user to install an extension that starts helpers, such as `subagents` from https://github.com/xuansontrinh/pi-extensions, and to start pi again.
- Several helpers in parallel: start them at once, in one call when the tool takes several, and wait for all results.
- Model: `node "{{LW_HOME}}/hooks/lw.mjs" model <role> --tool pi` prints it. When it names none, pass no model, so the helper uses the main session's model.
- Effort: the one the step passes on Claude Code. An extension may call it thinking level.
- Pass model and effort with each start, but only when the tool takes them. When it rejects one, start the helper again without it.

## Talk to the user

- A question: numbered plain-text options, your recommendation first, then end the turn.
- A skill for the user to run, written `/loopwright-<name>` or `$loopwright-<name>` in the skills: `/skill:loopwright-<name>`.
- A fresh session: `/new`, then `/skill:loopwright-flow`.
- Start command for another worktree: `cd <path> && pi '/skill:loopwright-flow'`.
