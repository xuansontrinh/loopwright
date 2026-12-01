# CLAUDE.md

Guidance for Claude Code (claude.ai/code) in this repo.

## What this is

`loopwright`: npm CLI (`npx loopwright init|update|uninstall`). Installs a Plan → Test → Build → Review → Done agent workflow (skills, subagents, enforcement hooks) into a git repo or user home. Claude Code is the primary, tested target; Codex is WIP. Zero runtime deps; Node >= 22.14, ESM, TypeScript.

## Commands

```bash
npm run build       # tsdown → dist/cli.js
npm run typecheck   # tsc --noEmit
npm run format:check # prettier --check; `npm run format` rewrites
npm test            # pretest builds first, then vitest run
npx vitest run test/cli.test.ts   # single file (build first)
npx vitest run -t "is idempotent" # single test by name
npm run dev -- init --dry-run     # build and run CLI on cwd
```

Unit tests import `src/`. E2E tests spawn `dist/cli.js` in temp git repos; hook tests spawn `content/hooks/*.mjs`. Rebuild before running vitest directly, or e2e uses stale output.

ESLint is dropped until typescript-eslint supports TypeScript 7 (typescript-eslint#10940; tracked in #20).

CI: `.github/workflows/ci.yml` runs typecheck + format:check + tests on every PR and push to `main`, on Node 22.14 (`engines` floor), 24, 26. `.github/dependabot.yml` opens weekly, cooldown-delayed PRs for npm and Actions. Pin actions to commit SHAs with a `# vX.Y.Z` comment; a test fails on any unpinned `uses:` in any workflow, including ones pasted from app templates. Resolve the SHA with `git ls-remote <repo> 'refs/tags/vX.Y.Z^{}'`: an annotated tag's own SHA is not the commit. Keep `npm ci --ignore-scripts`. Dependabot PRs are reviewed and merged by hand, never auto-merged.

`.github/workflows/format.yml` pushes a `npm run format` commit to same-repo, non-Dependabot PR branches using the `FORMAT_PUSH_TOKEN` secret (fine-grained PAT, this repo only, Contents read/write); without the secret it only warns. `ci.yml` still gates on `format:check`.

Releases: `main` is PR-only. Release = merged PR bumping `package.json` `version` (`npm version patch --no-git-tag-version`). After `ci.yml` passes on `main`, `.github/workflows/publish.yml` (`workflow_run`) runs for a version with no GitHub release: `npm stage publish` via OIDC (skipped if already on npm), then creates the `vX.Y.Z` tag and GitHub release. A maintainer approves the staged version on npmjs.com with 2FA. See docs/releasing.md.

## Architecture

- `content/` — **the product.** Copied verbatim (`{{LW_HOME}}` templated) at install; shipped in package `files`.
  - `skills/loopwright-{flow,plan,test,build,review,done}/SKILL.md` — stage behavior.
  - `agents/<role>.md` — one Claude-format source per role; `src/generate/agents.ts` renders `.claude/agents/*.md` and `.codex/agents/*.toml` with models from config.
  - `hooks/*.mjs` — plain Node, no build: `guard-locked-tests`, `stop-gate`, `reinject-context`, `precompact-instructions` (Claude Code only: tells compaction what to keep while a task is active), `plain-questions` (Claude Code only: sends an `AskUserQuestion` question back for a rewrite when it holds a task id the task file defines outside brackets or backticks; lets it through after 2 denials in a row), `lib.mjs`, `task-file.mjs` (pure text edits behind the writer commands) and `lw.mjs` (state tool the skills call; each stage's Setup reads it in one `lw.mjs brief <role>` call; `start`, `set`, `add`, `mark`, `edit` and `section` write the task file, and `stage`/`reopen` its header). Fail open; exit 0 silently under `LOOPWRIGHT_HOOKS=off`. `lw.mjs start` creates a missing `.loopwright/` (global installs, fresh clones) from `hooks/default-config.json`; a test pins it equal to `DEFAULT_CONFIG` in `src/core/config.ts`.
  - `prompts/commit-and-pr.md` — rules for commit messages, PR descriptions and issue text drafted at Done and Review.
  - `prompts/reviewer.md`, `prompts/simplifier.md`, `schemas/verdict.json` — reviewer procedure, Review's Simplify cut-proposal procedure (run by the reviewer agent) and verdict schema; the reviewer procedure and schema also serve headless cross-agent review.
- `src/cli.ts` — `node:util` `parseArgs` dispatch to `src/commands/{init,update,uninstall}.ts`.
- `src/core/` — `targets.ts` (repo vs global paths; each worktree has its own `.loopwright/` for tasks and state, `config.json` and `manifest.json` live in the main checkout's), `config.ts` (`DEFAULT_CONFIG`), `manifest.ts` + `writer.ts` (hash manifest; writes idempotent, honor `dryRun`, keep user-edited files).
- `src/install/` — `install.ts` orchestrates; `claude-settings.ts` merges hooks into JSON; `codex-config.ts` upserts the `# BEGIN/END loopwright` TOML block; `symlink.ts` handles `.claude/skills`; `loopwright-dir.ts` scaffolds `.loopwright/`.

## Conventions

- Content phrase assertions live in `test/content.test.ts` and `test/agents.test.ts`. Change them with any `content/` wording change.
- Rules shared by the tester, implementer and reviewer live once in `content/prompts/standards.md`; agent files and skills point to it and never copy a rule. Its test phrases live in `test/standards-content.test.ts`.
- Commits and PRs made in this repo follow `content/prompts/commit-and-pr.md`: short, plain, no task ids.
- Which branches loopwright commits on is decided only by the state tool's commit check and described only in `docs/configuration.md` ("Where commits are made"); the Review and Done skills point to `content/prompts/blocked-branch.md`, and no skill or other doc lists branch names.
- Hook tests that run `lw.mjs commit` switch to a working branch first: `makeRepo()` creates a repo on main, where commits are refused.
- Files under `content/` ship to every user's repo: never write "this repo" in them to mean loopwright; write "loopwright itself".
- One term for each idea lives once in `content/prompts/glossary.md`, with an identical copy at the root as `GLOSSARY.md` (a test pins them equal); each entry's `Not:` phrases are banned in `content/`, `src/`, `README.md`, `docs/*.md` and `CLAUDE.md` by `test/glossary-terms.test.ts`. A new term goes into both files. Skills read it in Setup; the tester, implementer and reviewer reach it through `standards.md`. The scan matches each phrase exactly, as a whole word: a hyphenated or inflected form (`context-reinjection`, a plural) slips past, so list each form in real use, and only forms in real use.
- How the main thread words messages to the user lives once in `content/prompts/user-messages.md`; skills point to it and never copy a rule. A skill step that shows the user something (a report, a relayed subagent field, a question) says to show it in plain words following that file. Its test phrases live in `test/user-messages-*.test.ts`.
- Before/after examples in prompt files steer the agent more than the rules around them, and phrase tests only count them: check each example against how loopwright actually works.
- Review keeps only high-impact findings, so `content/` wording that thins a spec's concrete rules can still pass: compare the wording with the spec before Done.
- A new skill in `content/skills/` must also be added to the `SKILLS` lists in `test/content.test.ts` and `test/init.test.ts`, the `loopwright-{…}` brace list in `docs/installation.md`, the README skills table, and be named by `loopwright-flow`; tests assert each. A user-facing skill outside the loop stages also gets its own `docs/workflow.md` section and a line in `docs/enforcement.md` and `docs/dogfood-checklist.md`, asserted in a `test/<skill>-docs.test.ts`.
- A new user gate (a point where a skill stops and waits for the user) is also added to the flow skill's Gates list, the "Where loopwright stops and waits for you" list in `docs/workflow.md`, `docs/dogfood-checklist.md`, and the answer sheet in `docs/benchmarking.md`; without the answer-sheet row, benchmark runs stop being comparable. A question that appears only when the user raises it (such as going back from Done) still goes in the Gates list, the docs/workflow.md stop list and the dogfood checklist, but gets no benchmarking answer-sheet row, since the answer sheet never reaches it. A question asked only on a failure path (such as a failed commit's retry, skip or commit it yourself) is a gate too, with the same lists.
- The fix skill and the fix section of `docs/workflow.md` each summarize the order of Plan's steps for a fix; when that order changes in the plan skill, change both summaries too.
- The "Goal intake" section is the same text in the plan, flow and fix skills, with `await-user` as its first step; a test pins both. A new step in Plan that is not task routing goes in the plan skill's numbered sections, not in Goal intake.
- Error-path tests for an `lw.mjs` command must assert that command's own message, not only exit 1 and no writes: an unknown command also exits 1 without writing, so such a test passes before the command exists.
- `lw.mjs` commands read `--name <value>` flags with the shared `flag()` helper, which also gives the missing-value error; never parse a flag by position.
- A new `config.json` key also gets its missing-key default in `lw.mjs`: it reads `config.json` raw, and an existing install's `config.json` is never rewritten, so older installs never get the key.
- A skill step that runs `lw.mjs stage test` or `stage build` inside another stage (Review's Simplify apply) is restored after compaction as that stage's skill, not the calling one: context restore maps the state's stage to a skill. Write what the step needs to resume into the task file before switching.
- A skill step that offers going back runs `lw.mjs await-user` before its question and `reopen` directly after the answer's `resume`, with no other state-changing `lw.mjs` call between (the writer commands only edit the task file and record no history event); otherwise the reopen is not counted as the user's choice and every re-lock in it is flagged (docs/enforcement.md, "Going back after Build began").
- A draft task header may carry `pending` for a line not decided yet; `lw.mjs` code that reads a header value treats `pending` as unset and falls back, and still fails on any other unknown value.
- Docs (`README.md`, `docs/*.md`): follow `docs/writing-documentation-guidelines.md` and re-read it before any docs change. Essentials: README is a landing page (what/why, then a short tested quick start, then links); reference detail lives in `docs/`; never mix tutorial, how-to, reference and explanation in one section; every command must work as written; keep maintainer material out of the user path. Test phrase assertions read `README.md` + `docs/configuration.md`; move assertions with the text.
- Task ids (AC, D, S and similar shorthands) live only in the task file. Never write them into tests, code, comments, commit messages or PR descriptions; name tests by behavior.
- Keep `README.md`, `HELP` in `src/cli.ts`, and the install summary in `src/commands/init.ts` in sync with CLI flags and workflow behavior.
- Code or tests that rely on facts from external documentation (tool labels, config keys, CLI flags, schema rules) carry a comment with the source URL next to the fact, e.g. `// https://junie.jetbrains.com/docs/junie-cli-subagents.html (Supported tool groups)`.
- To measure what a skill or `lw.mjs` change costs in tokens, follow docs/benchmarking.md (`scripts/usage-report.mjs` reads Claude Code transcripts; not shipped). On a Claude subscription the main thread writes the 1-hour cache, which costs 40× a cache read on Opus and Sonnet 5.5 (25× at the 5-minute rate an API key gets), so fewer cache writes and output tokens matter more than fewer cache-read tokens.
- Change reviews stay on the reviewer's configured model: a Sonnet replay missed a partial fix in every run, and Sonnet at `xhigh` cost more than Opus at `high` (docs/benchmarking.md, "Change review on Sonnet"). Measure again before proposing a cheaper reviewer model.
- Review replay states (docs/benchmarking.md, "Replay of past reviews") are rebuilt from session transcripts into a session scratchpad and are lost when it is cleared; a new replay must rebuild them first, which costs more than the review runs.
- When dogfooding loopwright here, acceptance tests go in new test files; never lock shared files like `test/content.test.ts` or `test/init.test.ts`: a lock covers the whole file and blocks later phrase-assertion edits.
- A loopwright task in this repo runs on the installed copy (global: `~/.config/loopwright`), not `content/`: new `lw.mjs` commands or skill changes reach tasks only after `npm run build` and `node dist/cli.js update --global` (or the repo-mode `update`). Update before starting a task too: an older installed copy lacks main's commands (for example `accept-locks`), and its skills differ from the ones the task changes.
- To run a loopwright task in a separate worktree, create it with `lw.mjs worktree`, then start a new session in the worktree (it prints the command); never work in it by path from another session, and never create or enter it with Claude Code's `EnterWorktree`. `lw.mjs`, the stop gate and context restore act on the session folder's `.loopwright/`, which holds that worktree's own tasks and state.
- A skill that can end turns while this worktree's task is in Build or Review, without working on that task, runs `lw.mjs await-user` once as its first step and never `resume`s itself; that task's own `stage`, `reopen` or `verdict` clears the wait. Await/resume around single questions leaves some turn blocked by the stop gate.
- Commands in skills and docs pass user text (goals, issue or log text) through a quoted heredoc (`<<'EOF'`), never inside double quotes, and quote skill mentions like `$loopwright-flow` with single quotes: double quotes run backticks and expand `$`. Text that must be a flag value (such as the question passed to `--resolves`) goes in single quotes, with each apostrophe written as `'\''`.
- The repo-mode `update` in this checkout also writes `.codex/` and `.junie/`, which are not tracked here; delete them before committing.
- To put a repo-mode install into a linked worktree, run `update` there, not `init`: `init` rewrites the main checkout's manifest options (profile, hooks, experiments) with that run's flags.
- The review fingerprint (`fingerprint` in `content/hooks/lib.mjs`) hashes file contents only, never whether a file is untracked, in git's index or committed: the slice and Done commits rely on a commit leaving a passing review valid.
- In hooks, check a piped stdin with `isatty(0)` from `node:tty`, not `process.stdin.isTTY`: touching `process.stdin` makes fd 0 non-blocking, so `readFileSync(0)` throws EAGAIN on a slow writer.
- On Claude Code (`--tool claude`) a blocking hook writes JSON to stdout and exits 0 (`deny()` in `content/hooks/lib.mjs`); Codex, Junie and a hook run without `--tool` keep stderr + exit 2. In hook tests exit 0 does not mean allowed: read a block with `blockReason` (`test/hooks/helpers.ts`). Claude Code still labels every block "hook error"; the JSON form only drops the command path.
- A hook that checks wording never flags a glossary term: the glossary makes those the words to use with the user. The question check sends back only task ids the task file defines.
- Relative imports in `src/` use `.js` extensions. No runtime deps (dev only).
- Write user-global config only in `--global` mode. Never delete settings files, `.loopwright/tasks/`, or `AGENTS.md`/`CLAUDE.md` content.
- Junie CLI hooks run with `cwd=~/.junie`: find the repo via payload `project_path`. Edits arrive as `apply_patch` with `tool_input.patch`. Project `.junie/config.json` hooks run only with `--config-location` (or from `~/.junie/config.json` with `--global`).
- Unstable or opt-in features go in the `--experimental` registry (`src/core/experimental.ts`), never their own CLI flag. `all` expands to explicit names at invocation, so new experiments are not enabled silently.
- Effort comes only from named profiles (`src/core/profiles.ts`, mirrored in `content/hooks/lib.mjs`; a test pins them equal); `config.json` has no per-role effort keys. Claude spawns pass `effort` from `lw.mjs brief <role>` (`lw.mjs effort scout --profile <chosen>` in Plan, where the profile is asked before the scout) (a spawn `effort` beats the agent file's, tested on Claude Code 2.1.321); Junie and Codex get it only at `init`/`update`. A skill that spawns another stage's role (Review's Simplify spawning the tester or implementer) takes that role's effort from `lw.mjs effort <role>`: its own `brief` returns only its own role's effort.
- `AGENTS.md` is a symlink to `CLAUDE.md`: edit `CLAUDE.md` only. `sed -i` or bulk replace on `AGENTS.md` turns the link into a regular file; exclude it or use `--follow-symlinks`.
- `npm run format:check` and `npm run typecheck` both cover `test/`: run `npm run format` and `npm run typecheck` before `lw.mjs lock`. A later format rewrites locked tests and breaks their hashes, and a type error in a locked test cannot be fixed without a reopen.
- To show that a fix test fails first, disable one guard at a time and restore it afterwards. A test that fails only when two guards are removed together pins neither of them.
- `lw.mjs` code that matches git paths against locks reads them with `-z` and `-c core.quotePath=false` (otherwise non-ASCII paths come back quoted and never match), and reads merge commits with `--cc`, not `-m` (`-m` diffs against every parent, so files the merge did not change are listed).
- On Windows git prints `C:/a/b` and Node uses `C:\a\b`: wrap git output in `path.resolve` before comparing or storing it. Temp dirs use 8.3 short names (`RUNNER~1`) while git returns long ones: resolve both sides of a path comparison with `realpathSync.native`. In tests, build an expected absolute path against the temp repo, not with `resolve()` in the test process: on Windows CI the checkout and the temp folder sit on different drives.
- Test temp dirs: a vitest global setup gives each run one temp root (`TMPDIR`/`TEMP`/`TMP` point at it) and removes it when the run ends, also after failures; a later run removes the roots of killed runs. Create temp dirs under `os.tmpdir()`, never a fixed `/tmp` path: a dir made anywhere else is never cleaned up.
- After `npm install --ignore-scripts`, `tsc` may be unlinked: run `npm rebuild typescript`.
- Skills change a task file only through the writer commands (`set`, `add`, `mark`, `edit`, `section`, `start`); a new skill step that edits the task file calls one; `test/task-file-writer-skills.test.ts` and `test/skill-writer-step-wording.test.ts` catch the common hand-edit wordings, not every one, so check a new step by reading it.
- Task-file writes go through a temp file and rename, so a read-only task file no longer forces a write error; a test forces one by making the `.loopwright/tasks/` folder read-only.
- The task file layout is read in `lw.mjs`, `reinject-context.mjs`, `plain-questions.mjs` and by `grep` in the flow, plan and done skills: a layout change updates each. Read a settings value with `settingValue` (`content/hooks/lib.mjs`), which skips a leading icon; icons come only from `TASK_FILE_ICONS` there, which a test pins equal to the plan template.
- The task file's progress block (Now line and step trail) is rebuilt from the recorded history on every task-file write by `lw.mjs`; a restart of the same task (`start --force` after a pull) keeps the trail, so a new history event that should show as a step, or a new way to restart a task, needs a progress test.
- Several task-file icons end in an invisible variation selector (U+FE0F): compare against the exact strings in `TASK_FILE_ICONS`, never a retyped emoji.
- New task and stub file names (`<date>-<HH-MM>-<title>.md`) come only from `lw.mjs` (`start` without a path, `park`, `worktree`): skills never build one by hand, and tests match the time part by its shape, never the exact minute.
- Sample files for the user to open (layout previews and similar) go in `research/`, which is git-excluded locally via `.git/info/exclude`, not in the session scratchpad.
