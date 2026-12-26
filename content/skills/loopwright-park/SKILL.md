---
name: loopwright-park
description: Use when work turns up while doing a task that does not belong in it. Captures it as a startable local task stub so the current task stays unchanged and the new one is planned later in a fresh session.
---
# loopwright park

Captures work found mid-task (call it B) as a stub, so the current task (A) keeps its scope, tests, state and diff. B is picked up later through normal Plan. Park runs in this main thread; do not spawn the subagents here.

## Setup

Before your first message to the user, read `{{LW_HOME}}/prompts/user-messages.md` and `{{LW_HOME}}/prompts/glossary.md` unless you already read them in this conversation, and write every message to the user by them, using one term for each idea.

When the user insists on something a loopwright rule refuses, at any point, follow `{{LW_HOME}}/prompts/user-overrides.md`.

In a pi session, read `{{LW_HOME}}/prompts/pi-sessions.md` first, unless you already did: the pi rules, for every step that depends on the tool.

1. Run every loopwright command from the worktree root: `cd -P "./$(git rev-parse --show-cdup)"`.
2. `node "{{LW_HOME}}/hooks/lw.mjs" dir` → `<lw>`. `null` inside a git repo → no task has started here yet; `lw.mjs park` creates `.loopwright/`, so continue. Not a git repo → tell the user loopwright must run inside a git repo, stop.
3. `node "{{LW_HOME}}/hooks/lw.mjs" status`. It prints a task → that is A. If A's `stage` is `build` or `review`, or in any stage when it shows an `awaitingUser` (a question still open, or a running Codex review), run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "parking follow-up work"` before asking anything, and `node "{{LW_HOME}}/hooks/lw.mjs" resume` after the answers: the stop gate does not push you past the questions, and what A was waiting for is kept. Otherwise run neither. "no active task" → park without a link.

## Steps

1. Restate B for the user to edit: a title, a one-paragraph goal, and evidence as `path:line` leads from what you already saw. No scouting: do not read more code to fill this in.
2. Ask one question, "Does this block the current task?", recommendation "no" (Claude: `AskUserQuestion`; Codex and pi: numbered text). It needs an active task; with none, skip it.
3. Run `node "{{LW_HOME}}/hooks/lw.mjs" park "<title>"`, adding `--blocks` when the answer is yes and `--kind fix` when B is a bug. It prints `{stub, foundWhile, blocks}`.
4. Write the agreed goal and the evidence into the stub (leave out the Evidence call when there are no leads: `section --set` refuses empty text), the text on stdin through a quoted heredoc (pick a delimiter that does not appear alone on a line in the text):
   ```bash
   node "{{LW_HOME}}/hooks/lw.mjs" section Goal --set --file <stub> <<'LW_TEXT'
   <goal>
   LW_TEXT
   node "{{LW_HOME}}/hooks/lw.mjs" section Evidence --set --file <stub> <<'LW_TEXT'
   <evidence>
   LW_TEXT
   ```
5. Blocking → suggest running B first in a new worktree (`node "{{LW_HOME}}/hooks/lw.mjs" worktree "<title>" --stub <stub>` moves the stub there; print the start command as `loopwright-flow` describes under "Goal intake"), and leave A as it is.
6. Tell the user the stub path (it lives in this worktree's `.loopwright/`) and that it is listed under A's `## Follow-ups`. Resume A where it was. When `resume` prints an `awaitingUser`, the interrupted question is open again: ask it again with the options `context main` prints (a running Codex review has no question).

## Rules

- Never change the current task (A): its scope, tests, state and diff stay as they were, apart from the follow-up line `park` adds to its task file. Do not edit code.
- Never start B. Starting it is `/loopwright-plan` or `/loopwright-flow` later, in a fresh session.
- Do not write task ids into the stub.
