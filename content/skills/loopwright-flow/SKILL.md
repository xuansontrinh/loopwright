---
name: loopwright-flow
description: Use to run or resume the whole loopwright loop (Plan, Test, Build, Review, Done) for a task, stopping at every point where the user must decide.
---
# loopwright flow

Runs the stage skills in order for the confirmed tier and resumes where a task left off. Each stage's own SKILL.md is the authority for that stage.

## Setup

Before your first message to the user, read `{{LW_HOME}}/prompts/user-messages.md` and `{{LW_HOME}}/prompts/glossary.md` unless you already read them in this conversation, and write every message to the user by them, using one term for each idea.

When the user insists on something a loopwright rule refuses, at any point, follow `{{LW_HOME}}/prompts/user-overrides.md`.

1. Run every loopwright command from the worktree root: `cd -P "./$(git rev-parse --show-cdup)"`.
2. `node "{{LW_HOME}}/hooks/lw.mjs" dir` → `<lw>`. `null` inside a git repo → no task has started here yet; `lw.mjs start` creates `.loopwright/` with the first task, so continue. Not a git repo → tell the user loopwright must run inside a git repo, stop.
3. Hooks check: in a pi session, read `{{LW_HOME}}/prompts/pi-sessions.md` (the pi rules, for every step that depends on the tool) and do its check instead. Otherwise `grep -l "loopwright/hooks/" .claude/settings.json .codex/config.toml .junie/config.json ~/.claude/settings.json ~/.codex/config.toml ~/.junie/config.json 2>/dev/null`. No match → warn the user once: "loopwright hooks are not installed, so nothing stops the implementer from editing the locked tests, nothing keeps the agent from stopping with work unfinished (stop gate), and a shortened conversation loses track of the task (context restore); run `npx loopwright init` to install them." Continue unless the user objects. In Codex, hooks also need approval via `/hooks`.
4. Junie: if a `loopwright-<role>` subagent fails because its configured model is not available to the user, spawn it again without `model` and `reasoningLevel` (Junie's default); this is not an error to report.

## Resume

`node "{{LW_HOME}}/hooks/lw.mjs" status`:
- Prints a task, and the user gave a new goal → the worktree is occupied: follow "Goal intake" below, never continue the task unasked. Prints a task, and no goal or the goal is that task → run `node "{{LW_HOME}}/hooks/lw.mjs" context main`: the starting context, with the next step, or the question still open (ask it again; one with a saved answer is not asked again), the goal, settings, criteria, open work items, decisions, saved findings and handoff note; `node "{{LW_HOME}}/hooks/lw.mjs" show <id>…` prints a left-out item in full. Do not read the whole task file. Continue with the next step it names (plan: `loopwright-plan` resumes the open plan; review: count rounds from the review log, which `node "{{LW_HOME}}/hooks/lw.mjs" log` prints).
- "no active task" → `grep -lE "^([^ ]+ )?status: active" <lw>/tasks/*.md`.
  - One or more files → ask the user which one (or a new task). For the chosen file, offer to rebuild state from it: `node "{{LW_HOME}}/hooks/lw.mjs" start tasks/<file>.md --base <base commit from its header>`, then `node "{{LW_HOME}}/hooks/lw.mjs" stage <stage from its header>`. Locked-test hashes are lost with the state: if the task already has acceptance tests and is past Test, tell the user; re-lock the test files named in its AC lines (`stage test`, `lock <files>`, then `stage <stage>`) only if the user confirms they are unchanged.
  - None, or the user wants a new task → continue below.
- Also list stubs parked by `/loopwright-park` (`status: proposed` in `lw.mjs tasks`, from any worktree; `grep -lE "^([^ ]+ )?status: proposed" <lw>/tasks/*.md` lists this worktree's). Offer each as start, drop, or a new task instead. Start → run `loopwright-plan` on it as in that skill ("Parked stubs"); a stub that sits in another worktree starts in a new worktree instead (`lw.mjs worktree "<title>" --stub <absolute path>`, then print the start command). Drop → run `node "{{LW_HOME}}/hooks/lw.mjs" set status dropped --file <stub path>`, where the path is the stub's worktree from `lw.mjs tasks` + `/.loopwright/` + its task (`--file tasks/<stub>.md` only finds this worktree's stubs); never delete it.
- An `olderLayout` entry listed under this worktree is a task from before tasks were kept per worktree: offer `node "{{LW_HOME}}/hooks/lw.mjs" adopt <task>` to copy it and its state (with locks) in. Nothing moves or is deleted unasked.
- No stubs and no task, or the user wants a new task → run "Goal intake" below for the user's goal, then start at Plan with the goal or spec path.

## Goal intake

A new goal, while open tasks may exist: `node "{{LW_HOME}}/hooks/lw.mjs" tasks` lists every worktree's open tasks (`inProgress`, each with its `goal` and `current`) and the parked stubs (`proposed`). Whether a task is related to the goal is your judgment; ask the user when unsure.

First step, before any question or message: if `node "{{LW_HOME}}/hooks/lw.mjs" status` shows this worktree's task in `build` or `review`, or in any stage with an `awaitingUser` (a question still open), run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "handing a new goal to a new worktree"` once, so the stop gate does not push this session into that task or spend its stop-block cap on any turn of this intake, and the open question is kept. Never run `resume` in goal intake: the wait clears when that task's own work resumes (its stage skill's `stage` call, `reopen` or `verdict`, or the `resume` after the answer to its open question), also when the user switches to continuing it.
- A related task in this worktree → ask whether to continue it. A related task in another worktree → do not start here; tell the user to continue it there and print the start command.
- Only unrelated tasks, and this worktree is free (`status` prints "no active task") → start the goal here.
- This worktree is occupied (`status` prints a task; the Plan stage counts) → say which task occupies it, suggest a new worktree, and never offer to close or shelve an unrelated task. On yes, pass the goal on stdin through a quoted heredoc, so backticks and `$` in it stay text (pick a delimiter that does not appear alone on a line in the goal), then print the start command.
  ```bash
  node "{{LW_HOME}}/hooks/lw.mjs" worktree "<title>" <<'LW_GOAL'
  <goal, exactly as the user wrote it>
  LW_GOAL
  ```
  It prints `{worktree, branch, base, stub, installMissing}`. Planning happens in the new session, from the stub, not here.
- `installMissing` true → the new worktree lacks the repo-mode install: say so and print `npx loopwright update` (run in that folder) before the start command.
- Start command, by tool: Claude `cd <path> && claude "/loopwright-flow"`; Codex `cd <path> && codex '$loopwright-flow'`; Junie `cd <path>`, then start Junie and run `/loopwright-flow`; pi: see the pi rules. This session does not change directory; the user starts the new session.
- A question of this worktree's task was open before the intake → once the start command is printed, ask it again with the options `lw.mjs context main` prints (a running Codex review has no question, and a question with a saved answer is not asked again).

## Run

Follow each stage skill in turn (Claude Code `/loopwright-<stage>`, Codex `$loopwright-<stage>`, pi `/skill:loopwright-<stage>`):
- small feature: `loopwright-plan` → `loopwright-build` → `loopwright-review` → `loopwright-done`
- standard (and any fix): `loopwright-plan` → `loopwright-test` → `loopwright-build` → `loopwright-review` → `loopwright-done`
- large: `loopwright-plan` → for each slice in order: `loopwright-test` → `loopwright-build` → `loopwright-review` → then one whole-branch `loopwright-review` → `loopwright-done`
- A fix (`kind: fix` in the task file header; set by `/loopwright-fix`, or by Plan after the user agrees to run a bug-like goal as a fix) runs `loopwright-test` at every tier: a small fix is never built without a locked repro test, unless the user insists (see Gates). Large keeps its slice loop.
- Going back is the user's choice only: at a deviation, an undecided review finding, blocking findings in review that show the approach is wrong, a picked minor finding inside a locked test, or a fix the user raises at Done, run `node "{{LW_HOME}}/hooks/lw.mjs" reopen <plan|test> "<reason>"`, with `--slice S<n>,S<m>` listing exactly the slices the go-back redoes (without the flag the state tool records the current slice, or the whole branch from Done; the flag replaces that default) (plan or test; accepted only after Build began; it sets the header `stage:` line, and `plan: draft` for plan; if it prints `"header": false`, run `set stage <plan|test>` and, for plan, `set plan draft`), then follow the stage skill it names. Except at Done and when siblings are included, leave `--slice` out while `slice` in `brief` is `whole branch` (as for a picked minor finding inside a locked test), so the go-back stays on the whole branch. Locked tests may then be edited by the tester in Test and are re-locked.
- A failed review returns to `loopwright-build` and then `loopwright-review`, up to the task's fix-round cap. So do minor findings the user picks to fix after the final passing review, once; when a picked one is inside a locked test, the task goes back to Test first, and when siblings are included too, one go-back to Plan covers both.

A "fresh session" answer (at the plan confirmation, or to the offer below) ends the turn after the stage is advanced; the next session resumes from `status` and the starting context, as in Resume.

Exploring is not a stage of the loop: to understand an unfamiliar codebase before any task, run `loopwright-explore` (`/loopwright-explore [folder]`).

Work found along the way that does not belong in the task goes to `loopwright-park` (`/loopwright-park`), which leaves the current task unchanged.

When a stage says to spawn the `loopwright-<role>` subagent, spawn the subagent and wait for its result; never do its work in this thread. After each stage, tell the user one line in plain words, following the rules file: what finished and what the next stage does for the user.

## Fresh session offer

The next stage needs nothing from the conversation, because the task file and the state tool hold it. So this offer is made when every stage of a task ends: Plan, Test, Build and each Review (a failed one before its fix round, a slice's and the whole-branch one). The stage skills point here. The plan confirmation is this offer for Plan; a reopened large task, which gets none there, gets it here after the confirmation.

On a small or standard task, do not stop: move the task on (step 3), say in one line that it is safe to switch to a fresh session now (`/clear`, then `/loopwright-flow`; in pi as the pi rules say), and go on.

On a large task, after every stage, stop and ask whether to continue here or in a fresh session:
1. Write up to five lines of things learned so far that Done may propose for `AGENTS.md`: `node "{{LW_HOME}}/hooks/lw.mjs" section "Notes for Done" --append`, the lines on stdin through a quoted heredoc. Add any decision made in this conversation that the task file does not hold, with `node "{{LW_HOME}}/hooks/lw.mjs" add decision`, written and labeled as `{{LW_HOME}}/prompts/decision-labels.md` says. One missing from the Decisions part of `context main` can be listed under its `Left out` part, as replaced or for another slice: `show <id>…` prints it, and it is never added again.
2. Save the handoff note: `node "{{LW_HOME}}/hooks/lw.mjs" save note <<'LW_TEXT'`, the note, then `LW_TEXT`. It holds only what the task file, the code and git do not show: work in progress, failed attempts, environment quirks. At most 1,500 characters; it replaces the last one.
3. Move the task to the stage that comes next: `node "{{LW_HOME}}/hooks/lw.mjs" stage <test|build|review|done>`. After Plan, Build for a small feature and Test for every other task; Build after Test (Review, when Review sent the tests there after a pull), Review after Build, Build after a failed Review; after a passing one, as "After a pass" in `loopwright-review` says. If it prints `"header": false`, run `set stage <stage>`.
4. Run `node "{{LW_HOME}}/hooks/lw.mjs" await-user "fresh session offer"` and ask one question, continue here or in a fresh session, with the reason in one sentence, stated as a tradeoff: later turns re-read the whole conversation, so a fresh session saves tokens when much of the task remains, but it rewrites the cache, which can cost more than it saves when little remains; nothing is lost either way.
   - Continue here → run `node "{{LW_HOME}}/hooks/lw.mjs" resume` and go on. This answer is not saved: step 3 already moved the task on, so a new session that finds the offer without an answer skips it and goes on with the next stage.
   - Fresh session → run `node "{{LW_HOME}}/hooks/lw.mjs" resume && node "{{LW_HOME}}/hooks/lw.mjs" await-user "switching to a fresh session"` as one call, so the stop gate lets the turn end; the next stage call clears that wait. Tell the user what to type, by tool: Claude Code "`/clear`, then `/loopwright-flow`" (`/compact` also works and keeps a summary). On Claude Code also say, in plain words following the rules file, that the remaining stages cost less on a cheaper model: instead of `/clear`, leave this session and run `claude --model sonnet "/loopwright-flow"` in the same folder; subagents keep their configured models, and a role whose model is `inherit` follows the session model, so it would run on the cheaper model too; Codex and Junie: start a new session and run the flow; pi: see the pi rules. End the turn. If the user's next message arrives in the same session, run `resume` and continue with the next stage.

## Gates: stop and wait for the user

- the goal restatement and the effort profile (one prompt) before the scout, each high-impact question, the keep-or-stub question for work beyond the goal (right after an answer that widens the task, and once in the proposal), the "run this as a fix?" question for a bug-like goal, the low-impact batch, the tier/settings proposal, and the final plan confirmation;
- the slice commit question after a large-tier slice review passes (commit the files added to git's index with the shown message, or not);
- on a large task, the fresh session offer after every stage (continue here or in a fresh session);
- the new-branch question, when a commit is refused on a blocked branch (create a working branch and commit there, commit on the blocked branch anyway after one warning, or skip the commit);
- the commit-failed question, at a slice or at Done, when a commit fails (retry, skip, or commit it yourself);
- the question before a push, a PR or any other operation on the remote that the user asked for, at any point and also after a task is closed: do it only after a yes (`{{LW_HOME}}/prompts/remote-operations.md`);
- in a pi session, before the first helper: whether to go on when helpers would be unprotected, and the stop when no tool starts them;
- tester `Uncovered`/`Needs` items and implementer `Deviations`;
- a blocked check that cannot run on the host either, in Test, Build or Review (make it runnable, or go on without it);
- a tester, implementer or reviewer that could not load its starting context: the user sees the reason and deals with the cause before it is started again;
- a missing task file, when the starting context says so: the user restores it before the task goes on;
- the moved-branch question at the start of Build and Review, when the branch has new commits, at least one already on the upstream branch that the state tool did not commit (pulled commits, or this task's own);
- fixes: the no-repro gate (no locked repro test: provide evidence, find the faulty unit, or stop; never continue without one unless the user insists, after one warning) and, after the final passing review (whole-branch for large), the sibling gate (include siblings in this fix or list them as follow-ups), in one prompt with the minor findings question when there are both;
- each undecided review finding, each blocking finding Review doubts (fix or dismiss), the go-back-or-patch question when the reviewer's advice or Review's own check says blocking findings show a wrong approach (back to Plan, or patch), and the fix-round cap being reached (raise it, fix by hand and then Review again, accept the findings left, or back to Plan);
- the minor findings question, once per task, after the final passing review (whole-branch for large): which minor findings to fix now; the rest become follow-ups;
- going back from Done: when the user says at a Done question that something needs fixing, the question back to Plan, back to Test, or stay in Done;
- each AGENTS.md / docs change, the commit message and PR draft, and the commit question at Done (commit with that message, or not);
- the warning and yes when the user insists on something a loopwright rule refuses, at any point (`{{LW_HOME}}/prompts/user-overrides.md`).

In Test, Build, Review and Done (the commit questions, going back), run `node "{{LW_HOME}}/hooks/lw.mjs" await-user "<reason>"` before asking, save the answer while the task still waits, and only then run `resume`, as those skills say (at the fix-round cap the answer decides what ends the wait); otherwise the stop gate pushes you past the gate. Never answer a gate yourself or treat silence as approval. Commit only through the commit steps in Review and Done, after the user approves. When the user asks for a push, a PR or anything else that writes to the remote, follow `{{LW_HOME}}/prompts/remote-operations.md`; never do one unasked.
