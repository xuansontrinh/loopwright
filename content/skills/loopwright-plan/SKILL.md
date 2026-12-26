---
name: loopwright-plan
description: Use to start a loopwright task from a goal or an imported spec. Scouts the repo, builds an assumption ledger, asks the user about high-impact assumptions one at a time, confirms tier and checks, then writes the task file. Nothing is built in this stage.
---
# loopwright plan

Plan runs in this main thread. You state assumptions; the user decides. Do not edit code in this stage, and nothing is built until the user confirms the plan.

## Setup

Before your first message to the user, read `{{LW_HOME}}/prompts/user-messages.md` and `{{LW_HOME}}/prompts/glossary.md` unless you already read them in this conversation, and write every message to the user by them, using one term for each idea.

When the user asks for a push, a PR or anything else that writes to the remote, at any point, follow `{{LW_HOME}}/prompts/remote-operations.md`.

When the user insists on something a loopwright rule refuses, at any point, follow `{{LW_HOME}}/prompts/user-overrides.md`.

In a pi session, read `{{LW_HOME}}/prompts/pi-sessions.md` first, unless you already did: the pi rules, for every step that depends on the tool.

1. Run every loopwright command from the worktree root: `cd -P "./$(git rev-parse --show-cdup)"`.
2. `node "{{LW_HOME}}/hooks/lw.mjs" dir` prints the `.loopwright` directory (`<lw>` below). `null` inside a git repo → no task has started here yet; `lw.mjs start` (section 3) creates `.loopwright/`, so continue with a new task. Not a git repo → tell the user loopwright must run inside a git repo, stop.
3. `node "{{LW_HOME}}/hooks/lw.mjs" status`. "no active task" → this worktree is free; a new goal still goes through "Goal intake" below first (a related task in another worktree is not started again here), then continue with a new task. If it prints a task, run `node "{{LW_HOME}}/hooks/lw.mjs" context main` (the starting context: goal, settings, open questions, criteria, work items and decisions; `show <id>…` prints a left-out item) instead of reading the whole task file:
   - `stage: plan` and reopened (`reopened` in `status` is not null: a `reopen` event that no Build or Review has followed; its `reason` says why) → this is the same task returning to Plan for added scope, not a second task: keep its decisions, ACs and tests, except a decision that the reason says the findings question: put exactly those to the user again as section 4 questions, each with the finding that questions it, and keep the rest. Run sections 2–6 only for what the reason adds or changes (a new slice starts `[todo]`), then section 7. Do not ask whether the plan is abandoned. A return to Plan replaces a changed work item, criterion or decision, so the task file still shows what was built before: add its new version with `node "{{LW_HOME}}/hooks/lw.mjs" add work-item|ac|decision … --replaces <id>`, which crosses the old one out. Add new and replacing work items in the order of the work, since each goes to the end of its slice's list. Never rewrite an entry a Build may have worked from with `edit`, never type an order or a number into its text, and never mark a done work item `todo` again; the state tool refuses these. An entry added since the last Build (during this return, or just before it in Review, Done or Test) is still reworded with `edit`, until the next Build starts.
   - `stage: plan`, and the user gave a new goal unrelated to this plan → the worktree is occupied: follow "Goal intake" below, do not resume.
   - `stage: plan` → resume this plan: the first `— pending` item under `## Open questions`, else the proposal (step 6), else the confirmation (step 7). If the user says this plan is abandoned, offer to start the new one with `start --force` and the new goal's title on stdin through a quoted heredoc, no path (the old task file stays).
   - past `plan` → the task is in progress; tell the user to continue it with `/loopwright-flow`. Do not start a second here; a new goal follows "Goal intake".
4. `node "{{LW_HOME}}/hooks/lw.mjs" config` prints the main checkout's config; read `maxFixRounds` from it (missing key → 3).
5. `git status --porcelain` not empty → uncommitted changes will be part of the reviewed diff. Ask the user whether to commit/stash them first or include them; record the answer once the task file exists, with `node "{{LW_HOME}}/hooks/lw.mjs" add decision --tag asked <<'LW_TEXT'`, the decision on the next line, then `LW_TEXT`, written and labeled as `{{LW_HOME}}/prompts/decision-labels.md` says.
6. Upstream check: `GIT_TERMINAL_PROMPT=0 git fetch --quiet` (never prompts for credentials; it fails offline or without auth → skip this check). Then list `git log --oneline HEAD..@{u}`; with no upstream, use `HEAD..origin/HEAD`; with neither, skip. Repeat in any sibling repo the goal touches (e.g. a separate frontend repo). New upstream commits → tell the user and ask whether to pull first. A commit or branch that already touches the goal's feature → ask whether someone has already done this work. Once the task file exists, record each answer with `node "{{LW_HOME}}/hooks/lw.mjs" add decision --tag asked <<'LW_TEXT'`, the decision on the next line, then `LW_TEXT`, written and labeled as `{{LW_HOME}}/prompts/decision-labels.md` says.

## Goal intake

A new goal, while open tasks may exist: `node "{{LW_HOME}}/hooks/lw.mjs" tasks` lists every worktree's open tasks (`inProgress`, each with its `goal` and `current`) and the parked stubs. Whether a task is related to the goal is your judgment; ask the user when unsure.

First step, before any question or message: if `node "{{LW_HOME}}/hooks/lw.mjs" status` shows this worktree's task in `build` or `review`, or in any stage with an `awaitingUser` (a question still open), run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "handing a new goal to a new worktree"` once, so the stop gate does not push this session into that task or spend its stop-block cap on any turn of this intake, and the open question is kept. Never run `resume` in goal intake: the wait clears when that task's own work resumes (its stage skill's `stage` call, `reopen` or `verdict`, or the `resume` after the answer to its open question), also when the user switches to continuing it.
- A related task in this worktree → ask whether to continue it with `/loopwright-flow`. A related task in another worktree → do not start here; tell the user to continue it there and print the start command.
- Only unrelated tasks, and this worktree is free (`status` prints "no active task") → start the goal here.
- This worktree is occupied (`status` prints a task; the Plan stage counts) → say which task occupies it, suggest a new worktree, and never offer to close or shelve an unrelated task. On yes, pass the goal on stdin through a quoted heredoc, so backticks and `$` in it stay text (pick a delimiter that does not appear alone on a line in the goal), then print the start command.
  ```bash
  node "{{LW_HOME}}/hooks/lw.mjs" worktree "<title>" <<'LW_GOAL'
  <goal, exactly as the user wrote it>
  LW_GOAL
  ```
  Add `--kind fix` for a fix. It prints `{worktree, branch, base, stub, installMissing}`. Planning happens in the new session, from the stub, not here.
- `installMissing` true → the new worktree lacks the repo-mode install: say so and print `npx loopwright update` (run in that folder) before the start command.
- Start command, by tool: Claude `cd <path> && claude "/loopwright-flow"`; Codex `cd <path> && codex '$loopwright-flow'`; Junie `cd <path>`, then start Junie and run `/loopwright-flow`; pi: see the pi rules. This session does not change directory; the user starts the new session.
- A question of this worktree's task was open before the intake → once the start command is printed, ask it again with the options `lw.mjs context main` prints (a running Codex review has no question, and a question with a saved answer is not asked again).

## Parked stubs

Invoked without a goal (and no active task) → run `grep -lE "^([^ ]+ )?status: proposed" <lw>/tasks/*.md` and list the stubs `/loopwright-park` left, one line each (title, `kind`, `found while`, `blocks`). Offer: start one, drop one, or a new task. Drop → run `node "{{LW_HOME}}/hooks/lw.mjs" set status dropped --file tasks/<stub>.md`; never delete it. Start → treat the stub as an imported spec: run `start tasks/<stub>.md` (no title on stdin; it turns that same file into the task file in place, keeping its title, `kind`, `found while`, `blocks`, Goal and Evidence) instead of creating a second file. Unlike an imported spec, its goal is confirmed before the scout (section 1); its `## Evidence` is a lead for the scout, not a verified fact.

## 1. Input

- A goal in the user's words, or a path to an imported spec/plan (e.g. from superpowers).
- Restate the goal first, on every task with a typed goal, a bug report or a parked stub's goal, before the scout runs. Say in your own plain words what the user wants and what will change, and ask it as one question in the format of section 4: the user must confirm or correct it before you go on. In the same prompt as the restatement, ask which effort profile the task runs at (lean: trivial or mechanical; balanced: most tasks; thorough: cross-module or risky; deep: major refactors), the recommended profile first. The recommendation is your best guess from the restatement, and `balanced` when it does not show the size; the user has the last say and may confirm or change it. A corrected restatement asks both again. A goal with more than one reading lists the readings as options in the same question. Never skip it because the goal looks clear or obvious. A bug is restated in one sentence, observed and expected; its evidence intake stays after the scout. An imported spec skips the restatement but still gets the profile question on its own before its scout; a reopened plan skips both and asks nothing about the profile, since its header already has one. Once the task file exists, the confirmed restatement becomes its `## Goal` paragraph (`node "{{LW_HOME}}/hooks/lw.mjs" section Goal --set`, the text on stdin through a quoted heredoc) and is recorded as an `asked` decision. No `await-user` here: no task state exists yet.
- Called from `/loopwright-fix` → `kind: fix`; read "Fix tasks" below. Otherwise `kind: feature`.
- A goal that looks like a bug, without `/loopwright-fix` → never switch silently. After the restatement, ask one question (format of section 4), recommendation first: "Run this as a fix (repro test first)?" Yes → `kind: fix`; no → `kind: feature`. Once the task file exists, record the answer with `node "{{LW_HOME}}/hooks/lw.mjs" add decision --tag asked <<'LW_TEXT'`, the decision on the next line, then `LW_TEXT`, written and labeled as `{{LW_HOME}}/prompts/decision-labels.md` says.
- Imported spec: read it fully. Do not interview from scratch; run the assumption pass over it. What the spec states explicitly becomes a decision tagged `batch-confirmed` once the user confirms the batch; what it leaves implicit goes in the ledger.

## 2. Scout

Only after the restatement is confirmed, and before writing any assumption, spawn the `loopwright-scout` subagent and wait for its result. Give it the goal text plus the confirmed restatement, or the spec path (a fix: the bug report text, and "Fix tasks: report the fix inputs"). On Claude Code pass `effort` = the output of `node "{{LW_HOME}}/hooks/lw.mjs" effort scout --profile <chosen profile>` on the first spawn (follow-up scouts below use plain `lw.mjs" effort scout`, which reads the header); if the spawn rejects `effort`, fall back to spawning without it (the agent file's effort applies). In pi follow the pi rules.
Never ask the user a question the repo can answer. If the scout report leaves a repo fact open, look it up yourself or spawn the `loopwright-scout` subagent and wait for its result again with that one question.
A blocked check in the scout report means that test's result is unknown, not evidence of the bug: tell the user so, run nothing on the host for it and ask no new question. A fix's repro test still has to be seen to fail in Test.

## 3. Assumption ledger

List every assumption you would otherwise make silently, one line each: `A<n> [high|low] <assumption> — <evidence: scout path:line, or "none">`.
- **high-impact**: a wrong guess changes public behavior, an interface or name others use, a data/file format, scope, architecture, the test runner, or forces more than a small rework. When unsure, tag high.
- **low-impact**: everything else (internal naming, file placement following an existing pattern, minor edge-case choices).
- Cover: scope in/out, behavior and edge cases, interfaces and paths, error handling, compatibility, how it is tested (no test runner in the repo → high-impact), docs to update, extending an existing mechanism (the scout's `Mechanisms` line) vs adding something new. Behavior that differs by environment, deployment or tenant is high-impact unless it extends a mechanism the scout found.

Show the user the whole ledger in one compact message, as a numbered list in plain words following the rules file: each item says what is assumed and what a wrong guess would change, with its label (`A<n>`, a path) in brackets after. The same goes for the decisions whenever you show them: a plain numbered list. The task file keeps its `A<n>`, `D<n>` and `AC<n>` line shapes unchanged, because hooks read them. Then create the task file with `start`, the title on stdin through a quoted heredoc (no path: the state tool names the file and prints it as `task`; if `dir` printed `null`, this creates `.loopwright/`, so run `dir` again for `<lw>`; a fix adds `--kind fix`):
```bash
node "{{LW_HOME}}/hooks/lw.mjs" start --profile <chosen profile> <<'LW_TEXT'
<title>
LW_TEXT
```
It writes the task file in the layout of the Task file template, with status `active`, stage `plan`, `plan: draft`, the chosen profile, the worktree, branch and base commit, and the empty sections. Every command below that writes the task file follows the same shape: the ids, tags and values are flags, and the text comes on stdin through a quoted heredoc (pick a delimiter that does not appear alone on a line in the text). Put every unresolved ledger line under `## Open questions` with `node "{{LW_HOME}}/hooks/lw.mjs" add question`; it is removed as the decision or assumption is added with `--resolves '<question>'` (the question's text exactly as in the file, without its origin label, each apostrophe in it written as `'\''`), so a resumed session knows what is still open. Starting early lets the hooks restore this task after compaction; it builds nothing.

## 4. High-impact questions, one at a time

For each high-impact item, most impactful first: ask ONE question, wait for the answer, write it to the task file immediately, then ask the next.
- Write every question for a reader who does not know the code, following the rules file: first say in one plain sentence what the feature does for its users and what will change.
- Claude Code: use `AskUserQuestion` with 2–4 options, your recommendation first and marked "(recommended)".
- Codex: numbered plain-text options, recommendation first. The first time, add: "Tip: `/plan` mode offers structured prompts."
- pi: numbered plain-text options, recommendation first.
Record the answer with `node "{{LW_HOME}}/hooks/lw.mjs" add decision --tag asked --resolves '<question>'`, the decision as the first stdin line, one short sentence that holds the whole rule, then a `reason: <why>` line per reason and a `rejected: <option, why>` line per rejected option (the tool numbers it and writes the icon). Write and label it, and every decision after it, as `{{LW_HOME}}/prompts/decision-labels.md` says; before the slices exist, only `--replaces` applies. An answer that raises a new high-impact question goes into the ledger and is asked the same way.

Beyond the goal means something the restated goal neither asks for nor needs in order to work: a new feature, option, command or setting, or a second problem. (Not counted: docs and lists the repo's own rules require, and edge cases of the goal's own behavior.)
After an answer to a high-impact question, or a batch override (section 5), that adds something beyond the goal, and before the next question, say in plain words what goes beyond the goal and roughly how much work it adds, in plan units: how many acceptance criteria or work items, whether it needs its own slice, whether it would raise the tier. Then ask one question (format above, recommendation first): keep it in this task, or save it as a stub to plan later. Never split off or drop it without asking. A fix's siblings keep their own question (see "Fix tasks"); do not ask about them again here.
- Record the answer with `add decision --tag asked`, with a `rejected:` line for the other choice.
- Keep it → it stays in the plan. Stub → save it yourself, not handing it off to `/loopwright-park`: run `node "{{LW_HOME}}/hooks/lw.mjs" park "<title>"` without `--blocks` (a stub never blocks this task, so there is no "does this block?" question), which prints `{stub, foundWhile, blocks}` and adds the follow-up line to this task, then write the stub's goal from what was said here: `node "{{LW_HOME}}/hooks/lw.mjs" section Goal --set --file <stub>`, the text on stdin through a quoted heredoc.

## 5. Low-impact batch

Send all low-impact items in ONE numbered message: "Reply ok, or override by number." Do not ask them one by one.
Write the result immediately: accepted → `--tag batch-confirmed`, changed by the user → `--tag overridden` with the user's version. Choices about what to build go in with `add decision`; facts about the repo or environment with `node "{{LW_HOME}}/hooks/lw.mjs" add assumption` (its tags: `confirmed`, `batch-confirmed`, `overridden`).

## 6. Proposal

In one message, propose and explain each in one line, in plain words following the rules file (how big the work is, how much testing, how much review effort), with the name in brackets after:
- **tier**: `small` (one area, few files, low risk; no acceptance-test stage for features, the implementer writes tests for every AC; a fix always runs Test), `standard` (default; tests first, then build), `large` (several separable parts; split into ordered slices, each run Test → Build → Review, then one whole-branch review).
- **profile**: `lean` (trivial or mechanical), `balanced` (default; most tasks), `thorough` (cross-module work, risky changes), `deep` (major refactors, complex redesigns). It sets subagent effort for the task. It is pre-filled with the profile chosen before the scout; say so when the scout's findings suggest a different one. The user confirms or changes it. Written as `profile: <name>` in the header; Test, Build and Review read it via `lw.mjs brief <role>`.
- **two-pass** review on/off: on when the implementer's claims matter beyond what tests show (performance, migrations, concurrency, external APIs); otherwise off.
- **fix-round cap**: default `maxFixRounds` from config; may be lower for small tasks.
- **check commands**: exact lint / typecheck / test commands from the scout report.
- **acceptance criteria** `AC<n>` (fix tasks: see "Fix tasks"; show them as plain sentences of what the user will be able to see or do, with the label in brackets after): observable behavior, each with the module path and export the test will use (the tester stops without one), and the planned test file. Large tier: slices `S<n>` with their ACs.
- **work items** `W<n>` (every tier; show them as a short ordered list of the concrete work, each in plain words with the label in brackets after): one line each, what changes, then the files in brackets; about 3–10 per task, per slice in a large task. The implementer follows this list and marks each item done, so the user sees how far Build is and can correct the list before anything is built.
Before showing the proposal, check the acceptance criteria, slices and work items you propose against the restated goal. Items beyond the goal go to the user in ONE question listing every item, with the size they add (section 4's units); the user picks which become stubs, and the rest stay. Save and record them as section 4 says.
A criterion that only re-checks behavior that exists before the task: when an existing test already checks it, leave the criterion out, name that test as file:line in the proposal, and record it with `add assumption` (the test as its evidence); when no existing test covers it, keep the criterion and say why.
The user confirms or edits each item; write the outcome immediately: the header lines with `node "{{LW_HOME}}/hooks/lw.mjs" set tier|profile|two-pass|"fix-round cap"|checks <value>` (a value with spaces or backticks in single quotes), each criterion with `node "{{LW_HOME}}/hooks/lw.mjs" add ac` (`--interface <module, export>`, `--test <file>`), each slice with `node "{{LW_HOME}}/hooks/lw.mjs" add slice`, each work item with `node "{{LW_HOME}}/hooks/lw.mjs" add work-item` (the text on stdin; large tier: `--slice S<n>` puts it under its slice, `--slice whole` under the whole branch for whole-branch work, as after a go-back that stays on the whole branch, where the `slice` that `node "{{LW_HOME}}/hooks/lw.mjs" brief implementer` prints is `whole branch`, a replacing item too), and a changed criterion, slice or work item with `edit <id>` (once Build has begun, Setup says what is replaced instead; a work item under the wrong slice moves with `edit W<n> --slice S<n>|whole </dev/null`; a decision's or assumption's tag is fixed with `edit <id> --tag <tag> </dev/null`, and its sub-lines such as `reason:` and `rejected:` are replaced with `edit <id> --sub-lines`, one per stdin line).
Large tier: once the slices are in the task file, go through every decision recorded before them and label each one that matters to one slice only: `node "{{LW_HOME}}/hooks/lw.mjs" edit D<n> --slice S<n> </dev/null`.

## 7. Confirm

Show the task file path and a short summary in plain words following the rules file: what will be built and why, how big the work is, what the user will be able to see or do when it is done, and how it will be checked; not counts of decisions or criteria. Ask for explicit confirmation. Until the user confirms, keep editing the plan; never start Test or Build.
On a large task that was not reopened, save the handoff note before you ask, as step 2 of "Fresh session offer" in `loopwright-flow` (read its SKILL.md if it is not in this conversation) says, so it is on disk whatever the answer; save it again before asking again if it changed.
Safe point: for tier standard or large (fixes of those tiers included) and a task that was not reopened, the confirmation offers three answers: confirm and continue here; confirm and continue in a fresh session; keep editing. The small tier and a reopened task (Build has begun) keep the two answers confirm and keep editing, with no fresh-session offer. Give the reason in one sentence, stated as a tradeoff: later turns re-read the whole conversation, so a fresh session saves tokens when much of the task remains (a large task, a long plan conversation), but the new session rewrites the cache, which can cost more than it saves on a short task; nothing is lost either way because the task file holds the plan.
After the confirmation, a small task, and a large reopened one, also follows "Fresh session offer" in `loopwright-flow`.
On explicit confirmation, run `node "{{LW_HOME}}/hooks/lw.mjs" set plan confirmed` (Test and Build refuse to run without it). Then, unless the task was reopened (keep its base commit so the review scope stays whole), if `git rev-parse HEAD` differs from the recorded base commit, rerun `node "{{LW_HOME}}/hooks/lw.mjs" start tasks/<file>.md --force`, which updates the base commit line. Then the next stage is `/loopwright-test` (standard, large, and every fix) or `/loopwright-build` (small feature); under `/loopwright-flow`, return to the flow.
On "confirm and continue in a fresh session", after the `plan: confirmed` step and the base-commit rerun above, in this order:
1. Write the notes and any missing decision as step 1 of "Fresh session offer" in `loopwright-flow` says (`node "{{LW_HOME}}/hooks/lw.mjs" section "Notes for Done" --append`, then `add decision`).
2. Run `node "{{LW_HOME}}/hooks/lw.mjs" stage test` (it updates the header), so the next session resumes at Test and not at this confirmation.
3. Tell the user what to type, by tool: Claude Code "`/clear`, then `/loopwright-flow`" (`/compact` also works and keeps a summary). On Claude Code also say, in plain words following the rules file, that the remaining stages cost less on a cheaper model: instead of `/clear`, leave this session and run `claude --model sonnet "/loopwright-flow"` in the same folder; subagents keep their configured models, and a role whose model is `inherit` follows the session model, so it would run on the cheaper model too; Codex and Junie: start a new session and run the flow; pi: see the pi rules. End the turn. If the user's next message arrives in the same session, continue with `/loopwright-test` as usual.

## Fix tasks

`kind: fix` adds this to the steps above. A missing `kind` header means `feature`, so older task files keep working.
- Sections (`start --kind fix` creates the headings): `## Bug report` (observed, expected, steps to reproduce, environment or version, logs or stack trace, already tried), `## Root cause` (starts as a hypothesis; Build confirms it), `## Follow-ups` (siblings the user chose not to include). Write the first two with `node "{{LW_HOME}}/hooks/lw.mjs" section "Bug report" --set` and `node "{{LW_HOME}}/hooks/lw.mjs" section "Root cause" --set`, the text on stdin through a quoted heredoc; a sibling goes under Follow-ups with `node "{{LW_HOME}}/hooks/lw.mjs" add followup`.
- Evidence intake: the scout runs first (section 2) and fills in what the repo can answer. Then ask for the missing evidence in one message, listing only the `## Bug report` items the scout could not fill in. Write the answers to `## Bug report`; "I don't know" is a valid answer and is recorded as such.
- The root-cause hypothesis goes in `## Root cause` and in the ledger as a high-impact assumption, shown to the user, who may correct it.
- Acceptance criteria keep the line shape with a leading tag, written with `add ac --tag repro` or `add ac --tag regression`:
  - `AC<n> [repro] <input or steps> → actual <symptom>, expected <behavior>`, then `interface: <module, export>` and `test: <file>` on indented sub-lines: at least one.
  - `AC<n> [regression] <nearby behavior that must not change>`, with the same two sub-lines: optional.
- The proposal states that Test always runs for fixes, whatever the tier. Tier is still about size.
- If the scout reports the same defect pattern elsewhere (siblings), ask one question, recommendation first: include them in this fix (one `[repro]` criterion each), or list them under `## Follow-ups`.
- Back in Plan with included siblings: one `[repro]` criterion per sibling. The reason also names picked minor findings → they are ordinary work of this plan (`node "{{LW_HOME}}/hooks/lw.mjs" log answer` prints them): one work item per picked finding outside locked tests, with `node "{{LW_HOME}}/hooks/lw.mjs" add work-item --from Reviewer --round <round that found it>`, on a large task under one of the reopened slices, or under the new slice for the siblings when the go-back reopened none (`--slice S<n>`, never `whole`), also when no slice covers its file, because whole-branch work is not built while a slice is open. One inside a locked test gets no work item: the reason takes it to the tester.

## Task file

Path: `<lw>/tasks/<YYYY-MM-DD>-<HH-MM>-<readable-title>.md` — today's date, the local time and a short title from the goal; `start` picks it. Keep meaningful casing (`2026-11-08-14-30-add-CLAUDE-to-project.md`); spaces become `-`; replace only filesystem-unsafe characters (`/ \ : * ? " < > |`). A `.md` at the end of the title is left out. If the name exists, append `-2`, `-3`, … before `.md`.
One line per entry (a decision's reasons and rejected options, a criterion's interface and test go on indented sub-lines); target ≤ ~250 lines for the main file, and above it a line under the Now line names the longest section.
A folder next to the main file, with the same name without `.md`, holds the rest: `decisions.md` the sub-lines of the decisions and the replaced ones; `S<n>.md` (`task.md` without slices), `whole-branch.md` and `minor-fixes.md` each finished piece of work once its review passes. The state tool reads the two as one task and moves the entries itself: look an entry up with `node "{{LW_HOME}}/hooks/lw.mjs" show <id>…` and the review log with `node "{{LW_HOME}}/hooks/lw.mjs" log`, wherever they are stored. Template, before anything moved out:

````markdown
# <title>

<!-- loopwright progress: written by the state tool, edits are overwritten -->
**Now: Plan** ▶️

Plan ▶️  
<!-- /loopwright progress -->

```yaml
🏷️ kind: <feature|fix>
🚦 status: active
📍 stage: plan
📋 plan: draft
📐 tier: <small|standard|large>
🎚️ profile: <lean|balanced|thorough|deep>
👀 two-pass: <on|off>
🔧 fix-round cap: <n>
🔬 checks: `<lint>` · `<typecheck>` · `<test>`
🌿 worktree: <path> (branch <branch>)
⚓ base commit: <sha>
```

## 🎯 Goal

> <one paragraph: what and why>

## ❓ Open questions

- [from Planner, first plan] <question> — <who answers, when>

## ⚖️ Decisions

- D1 🙋 [asked] [from Planner, first plan] <decision: one short sentence>
  - rejected: <option, why>
  - reason: <why>
- D2 ☑️ [batch-confirmed] [from Planner, first plan] <decision>
- D3 ✏️ [overridden] [from Planner, first plan] <user's version> (was: <your assumption>)

## 🔎 Assumptions

- A1 ☑️ [confirmed] [from Planner, first plan] <fact about repo or environment> — <evidence>

## 🧪 Acceptance criteria

- AC1 [from Planner, first plan] <observable behavior>
  - interface: <module path, export>
  - test: <file>

## 🛠️ Work items

- W1 ⬜ [from Planner, first plan] <what changes> [<files>]

## 🧩 Slices

- S1 ⬜ [todo] [from Planner, first plan] <slice> — AC1, AC2
  - W2 ⬜ [from Planner, first plan] <what changes> [<files>]

## 🔁 Review log

````

The state tool writes this layout, icons, numbering and origin labels (`[from …]`) included, so never type an order number or an origin into an entry's text: `start` creates the file, and `set`, `add`, `mark`, `edit` and `section` change it, so no step edits the task file directly. Fix tasks add `## 🐞 Bug report`, `## 🌱 Root cause`, `## 📌 Follow-ups` and `## 📎 Evidence`; a slice mark `[tested]` or `[passed]` carries 🧪 or ✅ in place of ⬜. A replaced work item or criterion stays in its place, crossed out: `- W1 ❌ [from Planner, first plan] ~~<what changes> [<files>]~~ (replaced by W3)`; a replaced decision is crossed out the same way, in `decisions.md` only.
The progress list between the two markers is written by the state tool and never edited by hand: `start` writes it with Plan running, and `lw.mjs` rewrites it at `stage`, `reopen`, `verdict`, `await-user`, `resume`, `done` and each writer command (`set`, `add`, `mark`, `edit`, `section`) on the active task, and overwrites any edit inside the markers.
Omit `## Slices` unless the tier is large; a large task has no `## Work items`, its items sit indented under their slice, or, for whole-branch work, under a final "Whole branch" line, and keep counting on (W2 follows W1). The work items of picked minor findings sit under a last "Minor fixes" line, in a task without slices too, unless siblings were included with them ("Fix tasks"). A work item is `⬜` until the implementer marks it `✅`. Keep `## Goal` and the `- D<n>` line shape: the context restore hook reads them.
