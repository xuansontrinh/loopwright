# Workflow in detail

The full flow behind `/loopwright-flow`. The [README](../README.md#how-it-works) has the short version. Each stage's `SKILL.md` in `content/skills/` is the authority; this page describes it. In pi (WIP), write `/skill:loopwright-flow` for `/loopwright-flow`, and the other skills the same way.

Legend: rounded boxes are steps, diamonds are decisions, hexagons are points where loopwright stops and waits for you. "Main thread" means your session; subagents run in their own isolated context.

## Large tier: slices

Plan splits a large task into ordered slices. Each slice runs Test, Build and Review. When the last slice passes, one review covers the whole branch.

```mermaid
flowchart TD
    plan(["Plan: slices S1..Sn with their ACs, confirmed"]) --> test["Test slice Sk<br/>tester writes and locks tests"]
    test --> build["Build slice Sk<br/>implementer"]
    build --> review{"Review slice Sk<br/>passes?"}
    review -- "blocking findings,<br/>rounds left" --> build
    review -- "cap reached" --> user{{"You decide: raise the cap (Build), fix by hand (Review),<br/>accept (counts as a pass) or go back to Plan"}}
    review -- "pass: mark Sk passed" --> more{"More slices?"}
    more -- "yes" --> test
    more -- "no" --> whole{"Whole-branch review<br/>against the base commit"}
    whole -- "blocking findings,<br/>rounds left" --> fix["Build fix round<br/>no new tests"]
    fix --> whole
    whole -- "cap reached" --> user
    whole -- "pass" --> done(["Done"])
```

## Fixing a bug

`/loopwright-fix` runs the same stages with `kind: fix` in the task file. The differences:

- **Plan**: your goal is restated and you confirm it along with the effort profile, then the scout reads your bug report, log or issue. You are asked once for missing evidence (error text, steps, expected behavior) and confirm a root-cause hypothesis.
- **Test never skips**, at any tier. The tester writes a `[repro]` test for the correct behavior and locks it only after it fails for the reported reason, not for an unrelated one. A `[regression]` test covers behavior that must keep working and passes already.
- **No repro stops the task.** If the tester cannot reproduce the bug, you choose: add evidence, say which unit is at fault (a new `[repro]` criterion is recorded), or stop; stopping marks the task `stopped`. If you insist on going on without a locked repro test (none reproduces the bug, or it cannot run on your machine), you get one warning; after your yes the fix goes on to Build, the implementer adds the tests it can, and the task file and the PR draft say that no test reproduced the bug.
- **Build** names the root cause first and fixes it; suppressing the symptom (catching the error, special-casing the input) is not a fix.
- **Review** checks that the fix addresses the root cause and lists sibling code with the same flaw. After the last review passes you decide whether to include the siblings. When there are minor findings too, the same prompt asks which of them to fix. Including the siblings goes back to Plan and Test for their repro tests, and the minor findings you picked are fixed in that same build; otherwise the siblings are recorded under `## Follow-ups` in the task file.
- **Done** puts the root cause, the repro test failing before and passing after, and the follow-ups in the PR draft.

## Parking work you find along the way

`/loopwright-park` captures work you notice while doing one task so the task does not grow. It restates the finding for you to edit, asks whether it blocks the current task (the recommendation is no), and writes a stub in `tasks/` with `status: proposed`. The current task's scope, tests and diff do not change; the stub is listed under its `## Follow-ups`. A blocking stub is best run first in a new worktree (see [Running tasks in parallel worktrees](#running-tasks-in-parallel-worktrees)).

Later, `/loopwright-flow` or `/loopwright-plan` without a goal lists the proposed stubs: start one (it goes through normal Plan in a fresh session), drop it, or begin a new task. Done lists the stubs found during a task, drafts issue text for each (shown, filed only when you ask) and adds a Follow-ups section to the PR draft when there are any. The commit message and PR draft are kept short and in plain words (`prompts/commit-and-pr.md`).

## Running tasks in parallel worktrees

One task runs per git worktree, each in its own session, so a new goal does not wait on an unrelated task. Each worktree holds its own tasks in `.loopwright/` (see [Installation](installation.md#worktrees)).

When you give `/loopwright-flow`, `/loopwright-plan` or `/loopwright-fix` a new goal, the skill runs `lw.mjs tasks`, a read-only listing of the open tasks and parked stubs in every worktree:

- A task that looks related to the goal: you are asked whether to continue it. If it is in another worktree, nothing starts here; you get the command to continue it there. Which tasks are related is the agent's judgment, and it asks when unsure.
- Only unrelated tasks, and this worktree has no task: the goal starts here.
- This worktree is occupied (it has a task, Plan stage included): the skill says what occupies it and suggests a new worktree. It never offers to close or shelve an unrelated task. On yes it runs `lw.mjs worktree "<title>"`, which creates the sibling folder `../<repo-folder>-<slug>` on a new branch `<slug>` from `origin/HEAD` (else `main` or `master`, else `HEAD`; `--base <ref>` overrides), writes a `status: proposed` stub with your goal there, and prints the command to start a session in it:

```bash
cd ../my-repo-add-export && claude "/loopwright-flow"      # Claude Code
cd ../my-repo-add-export && codex '$loopwright-flow'       # Codex
cd ../my-repo-add-export && pi '/skill:loopwright-flow'    # pi
cd ../my-repo-add-export                                   # Junie: start Junie, then run /loopwright-flow
```

`/loopwright-fix` adds `--kind fix`, so the stub keeps `kind: fix` and the new session still locks a repro test first (the default is `feature`). The new session lists the stub and plans from it in a fresh session. If the new worktree lacks the repo-mode install, the skill says so and prints `npx loopwright update` first. A stub from any worktree can start in a new worktree with `lw.mjs worktree "<title>" --stub <file>`; the original is marked `status: moved` and never deleted. Codex may ask for one sandbox approval to create the worktree (unverified; Codex support is WIP).

When Done closes a task in a linked worktree, it offers `lw.mjs carry`, which copies the worktree's proposed stubs to the main checkout's `tasks/` and marks the sources `status: moved`, so they outlive the worktree.

## Understanding an unfamiliar codebase

`/loopwright-explore [folder]` writes a walkthrough of a codebase, or of one folder of it, for someone new to it. It changes no code and runs no commands from the repository. Nothing outside `.loopwright/` is written unless you ask to copy the walkthrough in.

1. A scout maps the scope. If the working tree has uncommitted changes, you are asked whether to commit or stash first or go on; going on is recorded in the walkthrough header. You confirm the outline: the components (4 to 8 is readable) and one to three key flows to trace.
2. One read-only scout per component reports what it does, what it depends on, and where, with `path:line`.
3. The main thread writes the walkthrough and a list of claims, each with its `path:line`.
4. An answer pass: a scout gets only the open questions and looks for answers in the docs, `CLAUDE.md`, tests and git history. Answers become claims, defects go under "Possible problems found", and the rest stay under "Questions only the team can answer".
5. A fresh scout gets only the claim list and tries to disprove each claim. Refuted claims are fixed; `narrower` claims (true, but narrower than written) are narrowed or get the caveat folded in; unconfirmed ones are removed or moved to "Questions only the team can answer", and unconfirmed diagram edges are removed or drawn dashed.
6. You see both lists but are asked only about "Questions only the team can answer" and may answer any; your answers are marked as not verified in code.

The walkthrough goes under `.loopwright/explore/<date>-<scope>/walkthrough.md`, which is gitignored. It opens with what the system is, defines its words, then shows a context diagram and a component diagram before any detail. Runs resume from the files in that folder after an interruption; `lw.mjs explore "<folder>" --new` abandons an unfinished run and starts another. Copy the walkthrough into the repo yourself when you judge it good enough. That offer is withheld while a task is in `test`, `build` or `review`, so the copy does not join that task's diff.

## Plan, step by step

Plan runs in your main thread. Nothing is built until you confirm.

When one of your answers, or something Plan proposes itself, adds work beyond the goal (something the goal neither asks for nor needs in order to work), Plan says roughly how much it adds and asks whether to keep it in this task or save it as a stub to plan later. Nothing is split off without asking. A criterion that only re-checks behavior an existing test already checks is left out, and the test is named.

```mermaid
flowchart TD
    in(["Goal, or an imported spec"]) --> restate{{"Goal restatement and effort profile<br/>you confirm or correct both<br/>(an imported spec gets only the profile question)"}}
    restate --> scout["Scout subagent<br/>read-only repo map: files, conventions, checks, risks"]
    scout --> ledger["Assumption ledger<br/>every assumption tagged high or low impact,<br/>task file created with plan: draft"]
    ledger --> hi{{"Each high-impact assumption<br/>asked one at a time"}}
    hi -- "answer written to task file" --> more{"More high-impact<br/>items?"}
    more -- "yes, or a new one<br/>raised by an answer" --> hi
    more -- "no" --> lo{{"Low-impact batch<br/>reply ok, or override by number"}}
    lo --> prop{{"Proposal: tier, profile, two-pass review,<br/>fix-round cap, check commands, acceptance criteria"}}
    prop -- "you edit" --> prop
    prop --> conf{{"Final confirmation"}}
    conf -- "not yet" --> prop
    conf -- "confirmed: plan: confirmed" --> next(["Test (standard, large, any fix)<br/>or Build (small) for a feature"])
```

## Review, step by step

Review is a separate context that judges the change. This thread only dispatches reviewers, merges their verdicts, runs blocked checks and records the result.

The tester, implementer and reviewer all read one shared standards file, `prompts/standards.md` in the installed loopwright directory: named code rules with a reason each, such as using an existing mechanism before adding branches and keeping one home per fact. Your repo's own docs on architecture and conventions win over it on any conflict.

```mermaid
flowchart TD
    start(["Review"]) --> blind["A full review (blind pass over the whole diff): round 1, or the first<br/>round after going back to Plan or Test. Other rounds: the changes since the last review,<br/>plus a check that the earlier findings are fixed.<br/>Runs checks, re-hashes locked tests"]
    blind --> picked{"Checking minor findings<br/>you picked?"}
    picked -- "yes" --> merge
    picked -- "no" --> two{"two-pass on?"}
    blind -.-> codex["On Claude Code with Codex ready, Codex runs each<br/>verdict pass instead of the Claude reviewer;<br/>on any Codex failure the Claude reviewer runs it"]
    two -- "yes" --> second["Second pass: reviewer verifies the<br/>implementer's claims"]
    two -- "no" --> cross
    second --> cross{"Headless cross-agent<br/>review set?"}
    cross -- "yes" --> xa["Headless review by the other CLI.<br/>A missing or failing CLI is skipped, never blocks"]
    cross -- "no" --> merge
    xa --> merge["Merge verdicts: union of blocking,<br/>union of undecided, sum of dropped,<br/>advice: replan wins over patch"]
    merge --> host["Run each blocked check on the host;<br/>a failure there is blocking"]
    host --> b{"Blocking<br/>findings?"}
    b -- "yes" --> chk["Check each blocking finding:<br/>cited lines, proof, named decisions"]
    chk --> doubt{{"Each one it doubts:<br/>you choose fix or dismiss"}}
    doubt -- "all dismissed" --> u
    doubt -- "some left, or none doubted" --> adv{"Advice replan, or the check<br/>says the approach is wrong?"}
    adv -- "yes" --> goback{{"You choose: go back to Plan, or patch"}}
    goback -- "back to Plan" --> replan(["Plan again, with a fresh<br/>fix-round budget"])
    goback -- "patch" --> cap
    adv -- "no" --> cap{"Fix rounds used<br/>= cap?"}
    cap -- "no" --> fail["Record verdict fail"] --> build(["Build fix round<br/>then Review again"])
    cap -- "yes" --> stop{{"Record verdict fail and stop:<br/>you decide about the findings left"}}
    stop -- "raise the cap" --> build
    stop -- "fix by hand" --> hand{{"loopwright waits while you<br/>change the code"}} --> again(["Review again"])
    stop -- "accept" --> accepted["Log a passing round: each finding left<br/>is dismissed and becomes a follow-up"] --> pass
    stop -- "go back to Plan" --> replan
    b -- "no" --> u{"Undecided<br/>findings?"}
    u -- "yes" --> ask{{"Each one asked: fix or dismiss"}}
    ask -- "any fix" --> cap
    ask -- "go back" --> earlier(["Plan or Test again, with the<br/>same fix-round budget"])
    ask -- "all dismissed" --> pass
    u -- "no" --> pass["Record verdict pass<br/>bound to the working-tree fingerprint"]
    pass --> last{"Final review, with minor<br/>findings not asked about yet?"}
    last -- "no" --> after(["Done, or the next slice if large"])
    last -- "yes" --> pick{{"You pick which minor findings to fix;<br/>the rest become follow-ups"}}
    pick -- "none" --> after
    pick -- "some" --> small(["Build (Test first for a locked test),<br/>then Review again"])
```

The reviewer sorts each finding it can prove by whether it starts a fix round:

- A fix round starts for a problem someone following normal, documented use would run into, when the reviewer can name the steps that lead there, the harm and the fix. A broken requirement or decision counts only when its ordinary case fails, not when its wording happens to cover a rare one. These start one without such steps: an acceptance criterion with no test at all, a security hole or lost data (even when unlikely), a changed locked test, or a failing check. A finding of this kind that the reviewer cannot confirm comes to you to fix or dismiss.
- Minor findings start none: unlikely cases (even real bugs, and even when a requirement's wording covers them), cleanup such as repeated code, and weak tests. They are noted in the review log, and you see them all once, after the last review passes and before the commit question.

The minor findings you pick go through Build and then a review of the changed lines. One inside a locked test takes the task back to Test first, which makes that review a full one; the list says so next to it. At every task size, fixing them shows on its own "minor fixes" line of the progress list, every return to Test included; the line above ends at its passed review, and in a large task the slices stay passed. The reviewer gets the findings you picked and checks each against the code. One that is missing or only partly fixed is a blocking finding, so it goes back to Build under the usual fix-round cap. If you pick at least one, the main reviewer works alone from your answer until the next review that passes, even with two-pass or the headless cross-agent review on; after that your settings apply again. The ones you leave become follow-ups in the task file and in the PR draft. You are asked once per task: minor findings that a later review reports go straight to the follow-ups. On a fix where you also include siblings, the ones you pick are ordinary work of the new plan instead, without a "minor fixes" line or a review of their own (see [Fixing a bug](#fixing-a-bug)).

Each verdict carries one piece of advice from the reviewer: patch the findings, or go back to Plan because they cannot be fixed without reworking the plan's approach, with a reason. In a later round the reviewer leans toward going back to Plan when a blocking finding repeats the place or kind of an earlier one. Before a fix round starts, loopwright checks each blocking finding itself against the code it cites, its proof and any decision it names, without running the tests. A finding it doubts is real comes to you first, as fix or dismiss, one at a time, and a dismissal is logged with your reason. For the findings left, when the advice is to go back to Plan, or the check says the approach is wrong, you choose between going back to Plan, which reopens only the decisions those findings question, and patching; when both say patch, the fix round starts and the update states the advice. Round labels such as R3 are never reused; going back with a scope change only starts the fix-round limit again, and the fix round count in the Now line starts again there.

When the fix-round cap is reached, you choose how the task goes on. Your answer is recorded before the wait ends, so a new session picks it up:

- **Raise the cap**: the new cap is saved and the next fix round starts in Build.
- **Fix by hand**: the task keeps waiting while you change the code. Say when you are done, and Review runs again.
- **Accept**: the review log gets one more round, a passing one. Each finding left is logged there as dismissed with your reason and becomes a follow-up, and the task goes on as after any passed review.
- **Go back to Plan**: the same as for a wrong approach, with a fresh fix-round limit.

Round 1 of each scope (the task, a slice or the whole branch) is a full review: the reviewer sees its starting context from the task file and the whole diff and nothing else. The first review after any go-back, to Plan or to Test, is a full review too, but it keeps counting from the earlier rounds (R3 after two earlier rounds of that scope), not round 1. Other rounds review the changes since the last review, plus the code they touch, and confirm that the earlier findings are fixed. When loopwright cannot tell what changed (there is no record of the last review, or the earlier findings were not saved), it runs a full review instead. The one-line result tells you when a round looked only at the changes.

A reviewer whose checks run in a sandbox, such as Codex's, can meet a blocked check: one the sandbox stops from giving a real result, so it has neither passed nor failed. The reviewer lists it apart from its findings once a small command outside your project's code shows the same limit (a check that hangs is stopped with a time limit and counts too). Before the verdict is recorded, loopwright runs each blocked check on the host, outside the sandbox, without asking, and tells you the result. One that fails there is a blocking finding. The review passes only when every blocked check succeeded, unless one cannot run on the host either and you choose to go on without it. The tester and the implementer report blocked checks too: the tester does not lock the file that holds that test until the host run, and the implementer changes no code for it. If you go on without a host run in Test, the file is locked although its tests were never seen to fail; a fix's repro test stops the task instead, unless you insist on going on. In Plan, the scout reports a blocked check too: nothing runs it on the host, and that test's result counts as unknown, not as proof of a bug.

A verdict goes stale when the code changes afterwards, so Done re-checks the fingerprint and sends you back to Review if it differs.

When an approved pull changes a locked test, loopwright sends the task back to Test for those files only. The tester checks that each still tests its acceptance criteria, edits only what the pull broke, and re-locks it. The task then goes back to the stage that found the changed test, Build or Review. The re-lock is accepted under your pull decision, so Review does not report it.

## Taking a fresh session at a safe point

Every turn re-reads the whole conversation, so a long task gets more expensive with each turn. A fresh session stops that growth, but it has to write its cache again. It saves tokens when much of the task remains (a large task, a long plan conversation) and can cost more than it saves on a short task, so take it only when a lot of work is left. A safe point is the end of a stage: the next one needs nothing from the conversation, because the task file and the files loopwright saves hold it. What happens there depends on the task's size, and switching is always your choice:

- **Large tasks**: loopwright stops after every stage (each slice's Test, Build and Review, a failed review before its fix round, and the whole-branch review) and asks: continue here or in a fresh session.
- **Small and standard tasks**: after every stage one line says it is safe to switch now, and the work goes on without a stop.
- **Plan confirmation** is the offer for Plan on standard and large tasks and on fixes of those tiers: confirm and continue here, confirm and continue in a fresh session, or keep editing. Small tasks and a plan reopened after Build began keep the two-answer confirmation; a reopened large task is asked right after it.

Before it asks, loopwright writes up to five lines of what it learned under `## Notes for Done` in the task file, which Done reads later, adds any decision the task file is missing, saves a short handoff note and moves the task to the next stage. At plan confirmation only the handoff note of a large task is saved before the question; the rest follows your answer. If you choose a fresh session, type `/clear`, then `/loopwright-flow` on Claude Code (`/compact` also works and keeps a summary), or start a new session and run the flow on Codex and Junie. In pi, type `/new`, then `/skill:loopwright-flow`. If you keep typing in the same session instead, the flow carries on and nothing is lost.

A new session does not read the whole task file. It reads a starting context: the next step, any question you have not answered, the goal, the current slice's criteria and open work items, the decisions that still apply, the latest review findings and the handoff note. Each subagent gets the part its role may see; a blind reviewer gets no findings and no implementer report. See [Starting context and saved texts](enforcement.md#starting-context-and-saved-texts).

After Plan, the main thread only dispatches subagents and passes on their results, so a cheaper model there costs about half as much. On Claude Code, loopwright also offers this at these points: instead of `/clear`, leave the session and run this in the same folder, then the flow resumes from the task file.

```bash
claude --model sonnet "/loopwright-flow"
```

Start a new session this way rather than typing `/model` inside the old one: `/model` rewrites the whole conversation cache and can also change the default model for later sessions (observed, not documented). Subagents keep their configured models, and a role set to `inherit` follows the session model, so it also runs on the cheaper one. Leave Plan on the stronger model, where the decisions are made. loopwright never switches the model itself, and Codex, Junie and pi get no such offer.

## Where loopwright stops and waits for you

- The goal restatement and the effort profile before the scout, each high-impact question, the low-impact batch, the tier and settings proposal, and the final plan confirmation.
- The keep-or-stub question: when an answer, or something Plan proposes itself, goes beyond the goal, you choose whether to keep it in this task or save it as a stub to plan later.
- Tester `Uncovered` or `Needs` items, and implementer `Deviations` (accept, have it fixed, or go back to Plan or Test; an accepted one and a go-back are recorded as decisions before the task goes on).
- A blocked check that cannot run on the host either, in Test, Build or Review: make it runnable, or decide how to go on without it.
- In a pi session, before the first helper agent: when nothing confirms that the helpers load loopwright's protections, you choose whether to go on with unprotected helpers. When the session has no tool that starts helpers, it stops and says how to install one.
- A tester, implementer or reviewer that could not load its starting context: you see the reason and deal with the cause before it is started again.
- A missing task file: a new session, or one after compaction, asks you to restore it instead of going on with the task.
- Each undecided review finding, each blocking finding loopwright doubts is real (fix or dismiss), and the fix-round cap being reached (raise it, fix by hand, accept the findings left, or go back to Plan).
- While you fix findings by hand after the cap: say when you are done, and Review runs again.
- Minor review findings, once per task, after the last review passes: you pick which to fix now, and the rest become follow-ups.
- On a fix, siblings of the bug, after the last review passes: include them in this fix or list them as follow-ups. With minor findings to ask about too, one prompt holds both questions.
- Blocking review findings that show the approach is wrong: when the reviewer advises it or loopwright's own check says so, you choose between going back to Plan and patching.
- On a large task, the slice commit question after each slice review passes (commit the files added to git's index with the shown message, or not; an untracked nested git repo or a linked worktree of this repo is left out and named, with a `git submodule add` hint).
- On a large task, the fresh session offer after every stage: continue here or in a fresh session.
- A commit refused because the branch is not a working branch, at a slice or at Done: after one warning with the reason you choose a new branch (a suggested name you may change), commit on this branch anyway, or skip the commit.
- A commit that fails, at a slice or at Done: git's error is shown and you choose retry, skip (the changes stay added to git's index and the task goes on) or commit it yourself.
- When you insist on something loopwright refuses, at any point: one warning with what could go wrong and a safer way, then it waits for your yes.
- New upstream commits found before Plan and Build (Build asks only when they touch the task's files or feature).
- A moved branch: at the start of Build and Review, new commits since the task's base commit that are already on the upstream branch and that loopwright did not make (once per HEAD): whether they are pulled commits, left out of the review, or this task's own.
- Going back from Done: when you say at a Done question that something needs fixing, it asks whether to go back to Plan, go back to Test, or stay in Done.
- Each `AGENTS.md` or docs change, the commit message and PR draft, and the commit question at Done: commit with that message, or not.
- Before a push, a PR or any other operation on your remote that you asked for: it names exactly what it will do (for a push every commit, the remote and the branch, and which commits have not passed a review) and does it only after your yes. This also works after a task is closed.

When you park work, explore code, insist on an override, ask for a remote operation or bring a new goal while one of these questions is open, the question is kept and asked again afterwards, also when the session ends in between.

Your answer to one of these questions in Test, Build, Review or Done is saved before the task moves on. When the session ends right after it, the next one acts on the answer and asks only what is still open. The same holds for your yes to an override or to a remote operation; before a remote operation the new session checks that the branch is unchanged and the operation has not run yet, and asks you again when it cannot tell. The fresh session offer is the exception: a new session that finds it without an answer goes on with the next stage. See [Starting context and saved texts](enforcement.md#starting-context-and-saved-texts).

It never answers a gate itself, never treats silence as approval, commits only what you approve, and pushes or changes anything else on your remote only when you ask and approve it. You have the final say over its rules: ask for something a rule refuses, such as one commit that skips git hooks, an edit of one locked test in Build or Review, or a force push, and you get one warning with what could go wrong and a safer way. If you still say yes, the agent does it, for that one case only, and with an active task records it in the task file. It never suggests this itself. Refusals that keep the task records correct, such as an unknown command option, stay.

## Plain words in messages to you

Every message the agent shows you follows one shared rules file, `prompts/user-messages.md` in the installed loopwright directory: say what a thing is in everyday words first, give a name or id in brackets after it, say what each option does, and keep it short. Each skill reads the file once per conversation before its first message to you, and the agent is pointed back to it after compaction. The task file is written for the agents but laid out for you to read, see [Reading the task file](#reading-the-task-file). On Claude Code a hook also checks questions, see [Enforcement](enforcement.md#plain-words-in-messages-to-you).

## Reading the task file

The task file (`.loopwright/tasks/<date>-<HH-MM>-<title>.md`) opens with a progress list under its title: a Now line (the stage, the slice of a large task (after a go-back, the slice or slices being redone), "minor fixes" while the minor findings you picked are fixed, in Build how many work items are done, its fix rounds counted from the Review log, whether it waits for you, how the previous slice ended), then a trail of every step so far, one line per slice, such as `🧩 **slice 1:** Test ✅ → Build ✅ → Review ❌ → Build ✅ → Review ✅`. At every task size, the steps that fix the minor findings you picked sit on a line of their own, `🧩 **minor fixes:** …`. A status icon follows each step: ✅ done, ❌ review failed, ▶️ running now, ⏸️ waiting for you; ↩️ before a step marks going back. The state tool (`lw.mjs`) writes the progress list from the history it records, so it is always current and never edited by hand; a hand edit inside it is overwritten at the next write. The settings below it sit in a code block, one per line, and each section heading starts with an icon.

| Icon | Meaning |
| --- | --- |
| ✅ | Stage finished, or work item done |
| ▶️ | Stage running |
| ❌ | Review failed; on a work item, decision or criterion: replaced by a newer one |
| ⏸️ | Paused, waiting for you, with the reason on the first line (during an interruption, the reason of the original question) |
| ↩️ | Went back to an earlier step (before the step) |
| 🧩 | Slice line in the trail (large task), or the "minor fixes" line |
| ⬜ | Work item not done yet |
| 🙋 | Decision you made when asked |
| ☑️ | Decision or assumption you confirmed in a batch |
| ✏️ | Decision where you changed the agent's suggestion |

The task file, also called the main file, shows only what is being worked on now. A folder next to it with the same name holds the rest, and the main file links to it:

- `decisions.md`: why each decision was made, what was turned down, and decisions that no longer apply. The main file keeps one short sentence per decision.
- `S1.md`, `S2.md` and so on: each finished slice. A task without slices has `task.md` instead, and later work adds `whole-branch.md` and `minor-fixes.md`. When a review passes, that work's criteria, work items and review rounds move to its file, and one line with the result and a link stays.

If you go back to finished work, it returns to the main file until its review passes again. When the main file grows past 250 lines anyway, a line under the Now line names the section that takes the most room. The details are in [Task folder](enforcement.md#task-folder).

The work items are the ordered list of concrete work the implementer will do, one line each saying what changes and in which files; they sit in a "Work items" section, or under their slice in a large task (the items of whole-branch work sit under a "Whole branch" line after the last slice, and at every task size those of the minor findings you picked under a "Minor fixes" line, unless you included siblings with them). Plan shows them with the rest of the plan, so you can correct them before anything is built. In Build the implementer marks each one done as it finishes it and may add, split, reword or move items, which its report lists and the main thread tells you in a short note without stopping; on a fix round, Build adds one work item per problem before the implementer starts (findings of one review about the same problem share one), and the implementer marks each done; skipping one is a deviation you decide. A criterion's interface and test file sit on indented lines under the criterion. Each entry carries an origin label that says whose idea it was and when, such as `[from Reviewer, after S2 R5]` for a finding from review round 5 of slice 2, or `[from Planner, first plan]`; the names are Planner, Reviewer, Tester, Implementer, User and Main thread. Each addition to Notes for Done has its label on the line above it, and every return to Plan or Test is a line in the review log. When a return to Plan changes a work item or criterion, the old one stays where it was, crossed out, and names the new one (a replaced decision moves to `decisions.md`, crossed out the same way): `- W1 ❌ [from Planner, first plan] ~~Add a retry [src/send.ts]~~ (replaced by W4)`. The new work item goes to the end of its slice's list, so the list reads in the order of the work. The state tool writes the icons, numbers and origin labels itself, because the agent changes the task file only through its commands. A task file written before this layout keeps working: it gains the progress list at the next tool write and its folder at its next passing review, and its old entries stay without a label.

## What the hooks do along the way

- **Locked-test guard**: during Build, edit tools cannot touch locked test files, except one whose edit you approved.
- **Stop gate**: in Build and Review, the agent cannot finish its turn without a passing verdict that matches the current working tree, except while it waits for one of your decisions.
- **Context restore**: after context compaction, the session's starting context is printed again, the next step and any open question first; when it does not fit the hook's output limit, it names the command that prints the rest.
- **Compaction instructions** (Claude Code only): before a compaction, tells the summary to keep the task file path, the stage, any open question, unresolved review findings and decisions not yet in the task file.
- **Question check** (Claude Code only): while a task is active, a question to you that names a task id with no plain description before it is sent back to the agent for a rewrite; after 2 denials in a row it goes through.

Details and limits: [Enforcement](enforcement.md).
