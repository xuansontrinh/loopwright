# Dogfood checklist

Agent behavior is not covered by automated tests. Run this by hand before a release, in a scratch git repo with a working test runner. Re-run `npx loopwright init` (or `npm run dev -- init`) first, and confirm hooks are wired (`grep -l "loopwright/hooks/" .claude/settings.json`).

## Claude Code

Run one sample task per tier with `/loopwright-flow`.

| Tier | Sample task |
|---|---|
| small | Rename a helper function and update its callers |
| standard | Add a small utility with clear input/output rules (for example a slug generator with edge cases) |
| large | Add a feature spanning two or three separable modules (for example a CLI flag plus config plus output formatting) |

For each run, check:

- [ ] Plan restates the goal in its own words and asks the effort profile (recommended first) in the same prompt, and waits for you to confirm or correct both before the scout runs; the scout then runs at that profile's effort
- [ ] Plan lists assumptions, tagged high or low impact
- [ ] High-impact questions are asked one at a time (structured, via `AskUserQuestion`); low-impact ones arrive in one batch
- [ ] Answer a question with something beyond the goal (a new option the goal does not need): Plan says roughly how much it adds and asks the keep-or-stub question before the next question; choosing stub saves a stub listed under the task's follow-ups
- [ ] The task file in `.loopwright/tasks/` is updated immediately after each answer: a decision is one short sentence there, and its reasons and rejected options are in `decisions.md` in the folder next to it
- [ ] Tier, two-pass and fix-round cap are proposed and need your confirmation before any test or code is written
- [ ] Standard/large, and every fix: acceptance tests are written first, fail for the right reason, and are locked (`node .agents/loopwright/hooks/lw.mjs status` lists them)
- [ ] During Build, editing a locked test file through the agent's edit tools is blocked by the guard
- [ ] Override: insist on something a rule refuses (an edit of a locked test in Build; skipping the git hooks after a rejected commit): you get one warning with what could go wrong and a safer way, and after your yes the agent does it (`approve-edit` and a re-lock; `commit --skip-hooks`), records a decision and names it in the PR draft. It never suggests this unasked
- [ ] Saved answer: dismiss the first of two undecided review findings, then end the session: the new one runs no new review and asks only about the second. End it again right after approving a commit: the new session commits with the approved message without asking
- [ ] Saved yes: say yes to a push, then end the session before it runs: the new one checks the branch and the remote, pushes without asking, and `lw.mjs saved answers` prints `no saved answers` afterwards. Add a commit before the new session instead: it asks again. Say yes to an override and end the session: the new one does it, and the decision is in the task file
- [ ] Interrupted question: while Review waits for an answer, run `/loopwright-park`; after the stub is written the same question is asked again with its options. End the session during the park question instead: the new session asks the original question, and a go-back you choose then shows no unapproved re-lock
- [ ] Ending a turn in Build/Review without a passing verdict is blocked by the stop gate (and lets go after 3 blocks, with a warning)
- [ ] Review output matches `content/schemas/verdict.json`; only proven findings appear; undecided findings are put to you
- [ ] Minor review findings (unlikely cases, cleanup, weak tests) start no fix round; after the last review passes you see them all in one list and pick which to fix. The picked ones get one review of the changed lines (if one is inside a locked test, the task goes back to Test first and gets a full review), the rest show up as follow-ups in the PR draft, and you are not asked a second time
- [ ] Start a headless role without the rule for its `lw.mjs context` command: it changes nothing and replies that it could not load its starting context, with the reason. A reviewer held to the verdict schema returns `pass: false` with one blocking finding that names the command instead, and `save findings` refuses it as no verdict
- [ ] Rename the task file during Build and type `/loopwright-flow` in a new session: it asks you to restore the file and does not go on with Build
- [ ] Blocking findings with reviewer advice `replan`, or that Review's own check says show a wrong approach: you are asked whether to go back to Plan or patch; a blocking finding Review doubts is put to you as fix or dismiss, and a dismissal is logged with your reason
- [ ] Tamper with a locked test via shell (`sed -i`): Review fails on the hash mismatch
- [ ] Large: each slice runs Test, Build, Review, then a whole-branch review runs
- [ ] When a review passes, that work leaves the main file for its own file in the task's folder (`S1.md`, or `task.md` without slices) and one line with the result and a working link stays; going back to it brings it back
- [ ] Pick a minor finding after the last review, at any task size: the progress list shows the fixes on a new "minor fixes" line, below the line that ends at the passed review. Large: pick one inside a locked test and go back to Test once more from its Build: the steps stay on that line, the slices stay passed and one whole-branch review follows
- [ ] Going back to Plan and changing a work item, criterion or decision leaves the old one crossed out (❌) with the id of the new one (a decision in `decisions.md`), and the new work item at the end of its list
- [ ] `/compact` mid-task: the next step comes first, then the rest of the starting context (a fix task also restores `kind: fix` and the root cause)
- [ ] Claude Code only: run `/compact` with a task active and an open question; the summary keeps the task file path, the stage and the open question, and the agent does not re-read the whole task file afterwards
- [ ] Standard/large: plan confirmation offers continue here, continue in a fresh session, or keep editing; small tasks and a plan reopened after Build began keep the two-answer confirmation. Picking a fresh session writes `## Notes for Done`, moves the stage to `test`, and the new session resumes from the task file
- [ ] Large: when a slice review passes, you are asked whether to commit the slice (files added to git's index, `git restore --staged <file>` leaves one out, message shown); a commit that fails shows git's error and asks retry, skip or commit it yourself
- [ ] Large: after every stage you are asked whether to continue here or in a fresh session, the handoff note is saved first, and a fresh session started there names the right next step, also when you type `/clear` without answering the offer
- [ ] Small/standard: after every stage one line says it is safe to switch to a fresh session, and the work goes on without a stop
- [ ] A subagent starts from `lw.mjs context` for its role, not the whole task file; the implementer and reviewer save their result and reply with a short line
- [ ] On main (or any branch the configuration doc lists as blocked), the commit question is replaced by the new-branch question: create a working branch with a suggested name, commit on the blocked branch anyway after one warning, or skip; skipping leaves the changes uncommitted and the task goes on
- [ ] Ask for a push or a PR, mid-task and again after Close: the agent names every commit, the remote and the branch (for a PR also the title, description and target branch) and acts only after your yes; a force push gets one warning and is done after your yes to it
- [ ] Moved branch: pull upstream commits by hand mid-task; Build and Review list the new commits and ask once whether they are pulled (left out of the review) or this task's own; the same HEAD is not asked again
- [ ] Plain words: every message you see (stage updates, questions, the assumption list, the plan, relayed review findings, proposed code cuts, deviations) makes sense without knowing loopwright or the code; a task id such as `AC3` or a term such as "re-lock" never stands alone, and the plain description comes first
- [ ] Claude Code only, question check: a gate question never reaches you with a bare task id; if the agent tried one, the transcript shows it sent back once and asked again in plain words, and a third attempt after 2 denials in a row goes through
- [ ] Done proposes `AGENTS.md`/`docs/agents/` edits (each needs approval) and drafts a commit message, then asks whether to commit it at Done; declining leaves the changes in git's index and nothing is pushed; a commit that fails at Done shows git's error and asks retry, skip or commit it yourself
- [ ] Claude Code with the Codex CLI installed and logged in (`crossAgentReview` `codex`, the default): Review runs Codex instead of the Claude reviewer, and each round line in the review log names the reviewer; without Codex the Claude reviewer runs, with the reason in the log
- [ ] With Codex as the reviewer, a check its sandbox still blocks (such as a test that writes to your home folder) is run on the host without a question and its result told to you before the verdict is recorded; only a blocked check that cannot run on the host either is put to you: make it runnable, or go on without it

### Fix path

Run `/loopwright-fix` once on a real bug in the scratch repo, with a description that includes the observed and expected behavior and steps to reproduce. The generic checks above also apply to this run. Also check:

- [ ] Plan asks once for any missing evidence, and shows the root-cause hypothesis for you to confirm or correct
- [ ] A small fix still runs Test: the repro test is written by the tester, fails with the reported error or wrong output (not merely fails), and is locked before any code changes
- [ ] The reported symptom and the repro failure excerpt are compared; a different error or wrong output sends the tester back
- [ ] Build starts its report with `Root cause: <file:line>`, and the fix changes that code rather than catching the error or special-casing the repro input
- [ ] No-repro gate: on a bug the tester cannot reproduce, you are offered more evidence or a faulty-unit search, and Build does not start without a locked repro test unless you insist: then one warning, your yes, and the PR draft says no test reproduced the bug
- [ ] At the fix-round cap, each answer is recorded before the wait ends: accept adds a passing round with every finding left as dismissed and a follow-up, fix by hand keeps the task waiting and then runs Review again, and a raised cap shows in the task file before Build starts
- [ ] Going back from Build, Review or Done records your answer first, then runs `resume` and `reopen` in one call
- [ ] At a Done question, saying something needs fixing offers going back to Plan or Test (or staying in Done); choosing Test records `await-user`, `resume` and `reopen test` in a row, so the re-locks show as `relockedAfterReopen` and not as unapproved
- [ ] Sibling gate: if Review finds the same defect pattern elsewhere, you are asked once at the final pass (after the whole-branch review for large) to include the siblings or list them as follow-ups; "include" reopens Plan with one repro criterion per sibling
- [ ] Siblings and minor findings together: when the last review of a fix leaves both, one prompt asks both questions (only one of the lists: only its question). Include the siblings and pick a minor finding: one go-back to Plan covers both, the picked finding is an ordinary work item (large: under a reopened slice), and no "minor fixes" line appears. End the session right after answering: the new one goes back to Plan without asking again
- [ ] The PR draft states the root cause in one line, names the repro test(s) with "failed before, passes after", and lists the follow-ups

### Park path

- [ ] During a task, `/loopwright-park` restates the finding, asks one blocking question (recommending no), and writes a `status: proposed` stub; the task's state and diff are unchanged and the stub is listed under its `## Follow-ups`
- [ ] `/loopwright-flow` after Done lists the stub; starting it fills the same file in place

### Explore path

- [ ] `/loopwright-explore services/x` writes a run folder under `.loopwright/explore/`, stops at the outline gate, then runs one scout per component; the repo outside `.loopwright/` is unchanged
- [ ] Stopping midway and running `lw.mjs explore services/x` again resumes the same folder; `--new` abandons it and starts another
- [ ] The answer pass runs before the check: answered questions appear as claims, defects under "Possible problems found", and only "Questions only the team can answer" reach the questions gate
- [ ] With uncommitted changes, the outline gate raises the dirty tree; going on puts "plus uncommitted changes in N files" in the header

### Token cost

To measure what a task costs on the main thread before and after a change to the skills or hooks, run the fixed benchmark in [Benchmarking token cost](benchmarking.md).

- [ ] Choosing a fresh session also offers `claude --model sonnet "/loopwright-flow"`, and a session started that way resumes the task
- [ ] After a fix round, the next review is a changes-only review, the result line says so, and the review log line carries "changes only"

## Codex (WIP)

Codex support is work in progress; only install and discovery checks are listed. No end-to-end run has been done.

- [ ] `npx loopwright init` completes in a scratch repo
- [ ] `.codex/agents/loopwright-{scout,tester,implementer,reviewer}.toml` exist
- [ ] `.codex/config.toml` contains the `# BEGIN loopwright` block
- [ ] `codex features list` shows `hooks` enabled
- [ ] `$loopwright-flow` is discovered in Codex; hooks appear in `/hooks` for approval

## pi (WIP)

A short run of the workflow in the real pi with a real model. The automated check covers the protections with a scripted model, so run it first from a loopwright checkout, with the path to your copy of the [`subagents`](https://github.com/xuansontrinh/pi-extensions) extension:

```bash
npm run check:pi -- --subagents ../pi-extensions/subagents
```

You need pi 1.11.0 or later, logged in, with the `subagents` extension installed. In a scratch repo with a test runner, run `npx loopwright init`, start `pi` in its top folder, trust the project with `/trust` and start pi again. Then type:

```text
/skill:loopwright-flow add a slug generator with edge cases
```

- [ ] The agent restates the goal and asks for the effort profile as a numbered question in plain text, with its recommendation first, and ends its turn. No warning about missing protections appears
- [ ] After your answer the scout starts as a helper: the area above the editor shows `loopwright-scout` with its model, the newest `sol` model that `pi --list-models` lists (or the main session's model when there is none) and the profile's effort
- [ ] The tester helper writes the tests, sees them fail and locks them; `node .agents/loopwright/hooks/lw.mjs status` lists them
- [ ] In Build, ask the agent to try one edit of a locked test, only to see the guard block it: the call fails with "is a locked acceptance test", and the file is unchanged. The implementer makes the tests pass without changing one
- [ ] Before Review, tell the agent to stop here: the stop gate's "no passing review for the current code" appears in the conversation and the agent goes on, at most 3 times
- [ ] Run `/compact` during the task and type "go on": the agent names the right next step without reading the whole task file
- [ ] The reviewer helper runs on the newest `astra` model and saves a verdict; Done asks before it commits
- [ ] In a pi session whose tool for helpers does not confirm that it loads an agent file's `extensions`: before the first helper you are asked whether to go on with unprotected helpers. Without any such tool, it stops there and says how to install one
- [ ] Without a global install, start pi in a subfolder of the trusted project and start the workflow: the agent warns once that the protections are not loaded, and names the possible causes
- [ ] Without a global install, start `pi --no-approve` in the top folder, which ignores the project's trust for this run, and type the same command: the workflow does not start and no warning appears, because pi loads neither the skills nor the protections. The model gets `/skill:loopwright-flow` as plain text, so the agent does not ask for the effort profile
