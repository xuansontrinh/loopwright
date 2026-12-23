# loopwright commit and PR rules

How to write a commit message, a PR description and issue (ticket) text, for the main thread at Done and Review. People read them later to review, trace and maintain the change, and long or jargon-heavy text defeats that. The rules for the messages that present these drafts to the user are in `user-messages.md`.

## Rules

1. **Commit message: imperative subject of 72 characters or less, then a body of about 5 lines.** The body says why the change was made and what it changes. Add a rejected option only when a future reader would otherwise try it again; leave out lists of decisions and rejected options. Why: a reader of `git blame` needs the reason, and a long body hides it.
2. **PR description: a summary of 1–3 sentences on what changed and why, one or two lines on how it was checked, and the decisions a reviewer would question, one line each.** A section built from task records (tests changed after going back, follow-ups, a fix's root cause and repro test) appears only when it has content; add no assumptions section. Why: a reviewer reads the summary first, and an empty or low-value section makes the PR longer without helping.
3. **Plain words.** Use none of the terms of the loopwright process that made the change: stage names, review rounds, locked tests and task ids never appear. A change to loopwright itself still names the feature it changes. Name a file, function or command only where a reader needs it to find the change, in backticks. Why: the reader never saw the process, and a name they cannot place is noise.
4. **Issue text: a title, then what and why in a few lines, with `path:line` evidence.** The same plain words apply, and it names no task file. Why: an issue is picked up by someone who has not seen this work.
5. **The length targets are soft.** Split or cut a sentence rather than cut meaning. Why: a hard cap makes text choppy, but long text is the problem this file exists to prevent.

## Examples

**Before (commit message):**
Add slice commit

Implements D2 and D3 after review round 2. Decisions: commit via lw.mjs, never push. Rejected: auto-commit without approval, because the user wants to approve; rejected squashing slices, because history is lost. Locked tests: test/commit.test.ts. AC1-AC4 pass.

**After:**
Commit locally after each slice with the user's approval

A large change was left uncommitted until the end, so a failed later slice put earlier work at risk. The new `commit` command commits what is staged and never pushes.

**Before (PR description):**
## Summary
Implements the commit flow.
## Key decisions
D1, D2, D3, D4 (see task file)
## Rejected options
Auto-commit; squash.
## Notable assumptions
Git is installed.
## Verification
Round 1 failed, round 2 passed, locked tests unchanged.
## Follow-ups
None.

**After:**
## Summary
Commit locally after each slice and at the end, with the user's approval. A failed later slice no longer puts earlier work at risk.

## Checked
`npm test` passes, including new tests for the `commit` command.

## Decisions
- The command never pushes, so the user reads the commit before it reaches the remote.

**Before (issue text):**
Follow-up from task 2026-11-02 AC3: the thing is slow, see task file.

**After:**
Title: Full-repo scan runs on every hook call

`content/hooks/lib.mjs:120` lists every tracked file on each call, so a hook takes seconds in a large repo. Cache the list for the length of one hook run.
