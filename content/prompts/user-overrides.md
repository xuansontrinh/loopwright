# The user overrules a rule

For the main thread, when the user insists on something a loopwright rule refuses, whether the rule sits in a skill, a prompt, a hook or the state tool, and whether this file names it or not. The user has the final say.

## Asking

1. Put one warning in the question that asks for the yes: what could go wrong, and a safer way. The request is not yet that yes.
2. With an active task, run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "override"` before the question and `node "{{LW_HOME}}/hooks/lw.mjs" resume` after the answer: the stop gate lets the question wait, and a wait already there is kept.
3. After a yes, do it: do not refuse, do not work around it, and do not ask again. The yes covers that one case only; the next time, the rule holds again.
4. With an active task, record it with `node "{{LW_HOME}}/hooks/lw.mjs" add decision --tag asked --from User <<'LW_TEXT'`, what the user overruled on the next line, the why on a `reason:` line after it, then `LW_TEXT`, written and labeled as `{{LW_HOME}}/prompts/decision-labels.md` says. Done names it in the PR draft.
5. When `resume` prints an `awaitingUser`, the interrupted question is open again: ask it again with the options `context main` prints (a running Codex review has no question).

## Rules

- Never offer an override yourself: a question lists only the safe choices, and the warning comes only when the user asks for more than them.
- Only the main thread overrules a rule. A subagent never does so on its own: it reads the recorded decision in its starting context, and the main thread does itself what the subagent's instructions forbid it.
- Refusals that keep the task records correct stay: input the state tool cannot use (an unknown flag or id), protected entries (a replaced entry, or one a Build worked from) and the order of its records (such as going back before Build began). Say why, and name the way that works.

## Where a rule has its own steps

- A commit that skips git hooks: `lw.mjs commit --skip-hooks`, in the commit steps of `loopwright-review` and `loopwright-done`.
- An edit of a locked test in Build or Review: `lw.mjs approve-edit`, under "Rules" in `loopwright-build`, which settles another open question first.
- A fix without a repro test: the no-repro question in `loopwright-test`.
- A commit on a blocked branch: `{{LW_HOME}}/prompts/blocked-branch.md`.
- A push or another operation on the remote: `{{LW_HOME}}/prompts/remote-operations.md`.
