# Enforcement and its limits

Five hooks (plain Node scripts, no dependencies) are wired by default on Claude Code, three elsewhere:

- **Locked-test guard** (PreToolUse): during Build, blocks edit tools on locked test files.
- **Stop gate** (Stop): in Build or Review, blocks finishing unless a passing verdict matches the current working-tree fingerprint, a hash of the changed files' contents that also covers files inside submodules and nested git repos. It blocks at most 3 times per stage, then lets the stop through with a warning, so it cannot deadlock a session. It stands down while the agent is waiting for your decision.
- **Context restore** (SessionStart after compaction): re-prints goal, stage, decisions and next step from the task file.
- **Compaction instructions** (PreCompact, Claude Code only): while a task is active, tells compaction to keep the task file path, the stage, any open question, unresolved review findings and decisions not yet in the task file, and to re-read the task file afterwards.
- **Question check** (PreToolUse on `AskUserQuestion`, Claude Code only): while a task is active, sends a question back for a rewrite when it names a task id with no plain description before it. See [Plain words in messages to you](#plain-words-in-messages-to-you).

Each verdict also records the reviewed code as a git object in the repo's object store, so the next review round can see what changed; files inside submodules and nested git repos are recorded as ordinary files under their path, and `lw.mjs review-diff --base` shows the whole change since the base commit the same way. Nothing in your working tree, index or branches changes, and if git has cleaned the object up, the next round is a full review.

## Plain words in messages to you

Every skill tells the agent to read one shared rules file, `prompts/user-messages.md` in the installed loopwright directory, once per conversation and before its first message to you. After compaction, context restore and the compaction instructions point the agent back to it. This part works on Claude Code, Codex and Junie.

On Claude Code only, the question check adds a hook on `AskUserQuestion`. While a task is active it reads each question, header, and option label and description. It sends the question back to the agent, before you see it, when the text holds a task id that the active task file defines, such as `AC3`, `D2`, `A1`, `S2`, `R1` or `U1`, with no plain description before it; `S3` in a question about Amazon S3 passes unless the task has a slice S3. Glossary terms such as stop gate or fix round always pass.

Text in brackets, parentheses or backticks is not checked, so the label may follow the plain description. The denial quotes the text and names the rules file, and the agent asks again. Claude Code labels every blocked hook call "hook error"; the question check, the locked-test guard and the stop gate block with Claude Code's JSON answer, so that line no longer carries the hook's command path. Codex and Junie show the reason from stderr as before. After 2 denials in a row the next attempt goes through, so a question is never stuck. The check allows silently when no task is active, under `LOOPWRIGHT_HOOKS=off`, on unreadable input, and for any other tool.

Limits:

- Only questions are checked, and only for task ids. Glossary terms and every other message (stage updates, findings, reports) rely on the rules file alone.

## Code standards

`lw.mjs commit --prepare` and `commit` refuse to commit unless the branch is a working branch, before anything is added to git's index; see [Where commits are made](configuration.md#where-commits-are-made). A refused commit offers a new working branch (`lw.mjs branch`) or skipping the commit.

Commit messages, PR descriptions and follow-up issue text follow `prompts/commit-and-pr.md`, which the Done and Review skills point to; like the standards, it is enforced by prompts, not by a hook.

The shared standards file (`prompts/standards.md`) is enforced by prompts and review, not by a hook. Before Build, the Test stage reads the new test files; comments or doc blocks that restate a test name or an acceptance criterion send the tester back to edit and re-lock its tests. In Review, a violation of a named standards rule that the reviewer proves (the smaller version, both locations of a duplicated fact, the mechanism that was bypassed, or the hunk) is high impact and blocks the pass; one without proof is dropped.

## Task file writer

The skills change the task file only through `lw.mjs`, so the tool owns numbering, icons and line shape. A hand edit stays possible for recovery, and no hook blocks or warns on one. Every writer command edits the active task file, or the file named by `--file <path under .loopwright>` (a parked stub or another task); fails when it has neither; writes in the file's own layout (CRLF kept; a work item's icon is written in every file, the other icons only when the settings sit in a yaml block, plain lines in an older file); writes through a temp file and a rename; and records no history event, so a writer call may sit between `resume` and `reopen`. User text comes on stdin through a quoted heredoc; ids, tags and values are flags. They also rewrite the progress list, in the same write, when they edit the active task's file; a file named with `--file` that is not the active task keeps its list.

`lw.mjs start <task>` creates a task file that does not exist, from the title on stdin (one line; more is refused; stdin is not read when the task file already exists), with the settings block and the empty sections. A title it refuses (more than one line) is refused before anything is written, including the `.loopwright/` scaffold. On a `status: proposed` stub it fills the file in place and keeps its title, kind, links, goal and evidence. It never rewrites an active task file, except that `--force` updates its base commit line. A word after the path, a leftover `--` word, `--kind` on an existing file and `--profile` on an active one are refused before stdin is read.

`lw.mjs set <key> <value>` writes a settings line with its icon; `pending` is a value, `--unset` removes the line, and an unknown key is refused.

`lw.mjs add <type>` appends the next entry of its kind (one above the highest number in the file) and prints `{ "id": ... }`. The types are `decision`, `assumption` (both with `--tag`), `question`, `ac` (`--tag repro|regression`, `--interface`, `--test`), `slice`, `work-item` (one line of text; `--slice S<n>`, required in a task with slices, names the slice it goes under, or `--slice whole` for a whole-branch fix round, which creates a "Whole branch" line after the last slice on first use; `add slice` keeps new slices above it), `round` (`--scope <slice or whole>`; rounds are numbered per scope and restart after the last scope change), `finding`, `sibling`, `scope-change` and `followup`. The first stdin line is the entry's text, trimmed at the start, and each further line a sub-line, trimmed and without a leading `- `. `--resolves <question>` removes the open question the entry answers. A flag the type does not take is refused.

`lw.mjs mark <id> <state>` (a word after the state is refused) sets a slice to `todo`, `tested` or `passed`, and `lw.mjs mark W<n> todo|done` sets a work item.

`lw.mjs edit <id>` (a word after the id is refused) replaces the text of a decision, assumption, criterion, slice or work item from stdin (the new text is trimmed at the start), or one sub-line with `--test` or `--interface`; given together, the wording and the sub-lines change in one call. Stdin with more than one non-blank line is refused, and so is `--test` or `--interface` on anything but an acceptance criterion, and `--tag` on anything but a criterion, decision or assumption. `--tag repro` or `--tag regression` swaps a criterion's kind tag in place, or adds it after the id when the line has none; it needs no stdin text and combines with new text and the sub-line flags in one call. On a decision `--tag` takes asked, batch-confirmed, overridden, on an assumption confirmed, batch-confirmed, overridden; it swaps the icon with the tag and leaves the text alone, and any other tag is refused with the allowed ones. `--sub-lines` (decisions and assumptions only) replaces all of the entry's sub-lines, such as `rejected:`, with the stdin lines, one each, trimmed and without a leading `- `; it takes no new text, empty stdin removes every sub-line, and it combines with `--tag`. `edit U<k> --round <round>` moves a finding from the last review round (or `--from <round>`) to another round after the last scope change, named the way its line starts (`R2`, `R1 S2`, `R1 whole`); it keeps its number unless the target round uses it, then takes that round's next free number, and prints the id. `--from` needs `--round`, and a missing round, a missing finding, the same round, and `--round` or `--from` on anything but a finding are refused; `Sibling` lines and the counts on the round lines stay as they are. `--slice S<n>|whole` moves a work item to the end of that slice's list, or under the Whole branch line (created after the last slice when missing), keeping its number, done state and text; it needs no stdin text, combines with new text, and is refused in a task without slices, for a missing slice, for the slice the item is already under, and on anything but a work item.

`lw.mjs section <name> --set|--append` replaces or extends the body of a free-text section (Goal, Bug report, Root cause, Evidence, Notes for Done, Follow-ups and the others of the template) from stdin, and adds the heading with its icon, in the template's order, when it is missing. A word after the name is refused, and so is `--set` with no text.

`lw.mjs park` writes its follow-up line through the same writer, so it follows the same layout rule.

The other `lw.mjs` commands refuse input they would ignore in the same way, with a message naming it, exit 1 and nothing written: a word after the ones a command takes (`stage`, `branch`, `verdict`, `brief`, `effort`, `adopt`, `keep-base`, `codex-review`, `commit`), any argument to a command that takes none (`dir`, `resume`, `status`, `done`, `config`, `fingerprint`, `check-locks`, `tasks`, `carry`), an unknown `--flag` in `accept-locks`. `park` and `worktree` take the title, and `await-user` and `reopen` the reason, as one quoted word and refuse a second word; `worktree --stub` refuses `--kind`; `review-diff` refuses a `--` word other than `--stat` and `--base`; `brief` refuses `--tool` unless the role is `reviewer` and the value `claude`. The installer refuses extra words after its command, and `uninstall` refuses `--profile`, `--experimental`, `--no-hook` and `--no-symlink`. `commit --prepare`, `park` and `worktree --stub` never read stdin, so an open stdin does not hold them.

## Going back after Build began

`lw.mjs reopen <plan|test> "<reason>"` sends the task back to Plan or Test. Skills run it only after you choose to go back (a deviation, an undecided review finding, or a fix you raise at Done before Close). It is refused before Build began, for any other target, or without a reason, and the reason is recorded in the status history.

In stage test the tester may edit and re-lock tests. `check-locks` reports those re-locks as `relockedAfterReopen` (path and reason), which the reviewer treats as information and the PR draft lists. A reopen counts only when the three history events ending with it are `await-user`, `resume`, `reopen`, strictly in a row (the pair the skills run around your answer, then the reopen). Any event between them, such as the `stage build` the skills run before re-spawning the implementer, means it does not count. A re-lock after Build without a counted reopen, including one after a bare `reopen` an agent ran on its own, stays in `lockedAfterBuild` and the reviewer raises it as a finding. Back in Build, the guard blocks locked-test edits again.

`lw.mjs unlock <path>...` takes locked test files out of the lock list, for a file the tester deleted on purpose (the lock would report it missing for good). It works in the Test stage only, records an `unlock` event in the history, and refuses a path that is not locked without changing anything. An unlock after Build began counts like a re-lock: `check-locks` flags it in `lockedAfterBuild`, or lists it under `relockedAfterReopen` when a counted reopen came first.

`lw.mjs accept-locks --reason "<text>" [--restart] [<path>...]` takes a flagged re-lock, unlock or forced restart out of `lockedAfterBuild` and `forcedRestartAfterBuild` and lists it under `accepted` with its reason, as information for the reviewer. Review runs it when a decision in the task file covers the item, and when you dismiss a re-lock, unlock or restart finding, so it is not raised again and not asked again. A new re-lock of the same file is raised again, and so is a later forced restart. A locked test edited without a re-lock stays in `changed` and blocks; it cannot be accepted. A faked acceptance is not detected: the reason is whatever the caller wrote.

When an approved pull changes a locked test, `brief` lists it under `pulledLocks`: the file no longer matches its lock and a commit on the upstream branch changed it. It is recorded when the task's base commit moves to the pulled commits, and when the base is kept after a pull. The task goes back to the tester for those files only, who checks each still tests its acceptance criteria, edits only what the pull broke, and re-locks it; the re-lock is accepted under the pull decision, so it is not reported as blocking. A locked test edited by hand, or only in the task's own or local-only commits, is never listed there and stays in `changed`.

`lw.mjs park` (the `/loopwright-park` command) writes a task stub and a follow-up line only; it never changes worktree state or the history, so locks and the stop gate are unaffected.

`lw.mjs explore` (the `/loopwright-explore` command) writes only a run folder under `.loopwright/explore/`; it never touches worktree state or the history, so locks and the stop gate are unaffected.

`lw.mjs start` refuses a task file whose `worktree:` header names another worktree, and the skills send such a task to its start command. This safety net has a gap: `lw.mjs` sees only the folder it runs in, not the session's folder. An agent that `cd`s into another worktree and runs `lw.mjs` there passes the check, because the header then names the worktree it runs in; so does a session that stayed in the old worktree and starts a fresh task there. Start the new session with the printed `cd` command.

Limits, stated plainly:

- Shell edits (`sed -i`, redirects) are not intercepted. The review re-hashes locked tests and fails on any mismatch; that is the real backstop.
- The reopen rule checks only the order of those three events, not who ran them or why: an agent that runs `await-user`, `resume` and `reopen` in a row itself is not stopped. The implementer is told never to run `reopen`, `lock` or `stage`, and any other reopen is flagged, but nothing prevents the faked triple.
- State fields such as `awaitingUser` and the history log are tamper-evident, not tamper-proof. A determined agent can write them; the aim is to catch drift, not adversaries.
- Hooks fail open: if a hook crashes or state is unreadable it warns and allows, so a loopwright bug never bricks your session. Review checks remain authoritative.
- With `--no-hook`, none of this is enforced.
- Setting `LOOPWRIGHT_HOOKS=off` in a session's environment turns every loopwright hook into a silent no-op. The cross-agent review sets it on the headless `claude -p` reviewer, and `lw.mjs codex-review` sets it on the `codex exec` run that is the reviewer on Claude Code, so that session is not gated.

## Codex trust step (WIP)

Codex requires you to trust the project and approve hooks. After `init`, open Codex in the repo and approve the loopwright hooks via `/hooks`. Until approved, hooks do not run. This path is untested end-to-end.
