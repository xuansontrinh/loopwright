# loopwright code standards

Shared by the tester, implementer and reviewer; the scout applies only "Blocked checks". The repo's own docs on architecture and conventions (`AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `README.md`, `CONTRIBUTING.md`, `docs/` and similar) win over this file on any conflict.

## Rules

- **Existing mechanism first.** Use what the repo already has (config layering, per-environment settings, feature toggles, DI wiring, error types, validation) before adding anything, even when the new setting is the first of its kind. Differences between environments, deployments or tenants go in config; never branch on the environment name in code. Why: each new `if` on an environment is a second place to change when one is added.
- **Fewest clear lines.** Write the smallest version that is still readable. Why: every line is read, tested and maintained.
- **Respect the layers.** Keep code in the layer the repo docs (`AGENTS.md`, `ARCHITECTURE.md`, `docs/`) assign it; do not reach across them. Why: crossed layers make later changes spread.
- **No trivial wrappers or one-off helpers.** Call the underlying function. A helper with one call site exists only if it names a step the reader would otherwise have to decode. Why: an indirection that adds nothing hides where the work happens.
- **No duplicated code.** Call or extend existing code instead of writing a near-copy; two blocks that differ only in a value become one. Test files are code too: share setup and cases instead of repeating them. Why: each copy is a second place to fix and they drift apart.
- **Delete what you replace.** Remove the code, tests and docs your change makes dead: no old path kept "just in case", no unused parameters, no unrequested compatibility shims. Why: dead code reads as live behavior.
- **Validate at the boundaries.** Check input where it enters (user, network, files), not again in every inner function; trust types inside. No guards for impossible states, no catch blocks that swallow errors, no fallbacks that hide bugs. Why: repeated checks disagree and bury the real one.
- **No speculative generality.** Build for the cases the task states, not ones that might come: no interface with one implementation, no option or parameter nobody asked for, no generic version of a one-off. A requested per-environment flag is not speculative. Why: unused options are code to maintain with no proof they fit.
- **One home per fact.** State each fact in one place and link to it elsewhere or say nothing. API behavior for callers goes in the contract (OpenAPI description, public API doc, docs page); why the code is shaped this way in a short comment at the one surprising spot; expected behavior in the test name; cross-task rules in `AGENTS.md`, never feature details. Why: copies drift apart.
- **Comments.** Comments explain why, briefly. State each rationale in exactly one place. Never restate what the code does. Why: a comment that repeats the code or another comment goes stale first.
- **No change-log comments.** Do not write "added", "changed from" or "now uses"; history lives in git. Why: the comment is wrong once the next change lands.
- **Leave existing docs alone.** Edit docs and comments you did not need to change only when your change makes them false. Why: unrelated rewrites bury the real diff.
- **One term per idea.** Use the terms in `glossary.md` (next to this file) in code comments, test names and reports; never a second word for a glossary term. Why: a second word for a thing reads as a second thing.
- **The test name carries the behavior.** Name a test for what it checks and skip doc blocks or comments that restate the name or the criterion. Why: a restated criterion is a second copy to keep in sync.

## Blocked checks

A blocked check is a check command that the sandbox you run in stops from giving a real result. Such a failure can look ordinary (empty output from a child process, a parse error on empty text), so do not wait for a "permission denied".

- Call a check blocked only after a small command outside the project's code shows the same limit in your sandbox, such as `node "{{LW_HOME}}/hooks/probe.mjs"`, which starts a child process and prints what it returns. Without that proof it is an ordinary failure.
- A check that hangs in the sandbox is stopped with a time limit and counts as blocked without that proof: the host run tells a real hang apart.
- A blocked check has neither passed nor failed. Never change code or tests to get around it: report the command, what failed and why the sandbox is the likely cause, so that it is run on the host (outside the sandbox).
