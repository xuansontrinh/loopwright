# Start a loopwright role from another tool

Another tool or script can start one loopwright role (`loopwright-scout`, `loopwright-tester`, `loopwright-implementer` or `loopwright-reviewer`) as a headless Claude Code session with `claude -p --agent`. A headless session cannot ask you to approve a command, so it denies every call that no rule allows. A role that is started without its rules cannot run the formatter, lock its tests or record a work item. The launches below were run for real on Claude Code 2.1.353; [Codex launches (WIP)](#codex-launches-wip) and [pi launches (WIP)](#pi-launches-wip) are at the end.

This page shows the rules each role needs, how to check them before a real launch, and how to see what was denied. The roles themselves are described in [Workflow in detail](workflow.md); what stops a role from editing locked tests is described in [Enforcement and its limits](enforcement.md).

## Launch a role

Requirements: Claude Code, loopwright installed (the role files in `.claude/agents/`), an active task, and a shell that runs `bash`.

1. Go to the worktree root and name the state tool once. The locked tests and the task file are found from the root, so start every launch there. A global install keeps the state tool in your home folder; a repo-mode install keeps it in the repo, so use only the `LW` line for your install. The JSON output of each launch goes to a folder outside the working tree, so it never becomes part of the change that is reviewed and committed:

   ```bash
   UP=$(git rev-parse --show-cdup) && cd -P "./$UP" && ROOT=$PWD || exit 1
   LW="$HOME/.config/loopwright/hooks/lw.mjs"   # global install
   # LW=".agents/loopwright/hooks/lw.mjs"       # repo-mode install: use this line instead
   OUT=$(mktemp -d)
   ```

2. Set the stage the role works in. No role changes the stage itself, so the caller does it before the launch:

   ```bash
   node "$LW" stage test    # before the tester; `stage build` before the implementer
   ```

3. Run the [preflight](#try-a-read-only-preflight-first) with the role's rules.
4. Run the role's launch from [Rules per role](#rules-per-role), with the task file path in the prompt (the [reviewer](#reviewer) gets its own prompt, without that path):

   ```bash
   HOW="Read and list files with Read, Grep and Glob, never with cat, ls or head. Run git in the current folder without -C. Run each command on its own, without pipes or ;."
   PROMPT="Task file: $ROOT/.loopwright/$(node "$LW" status | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).task'). $HOW"
   ```

5. [Read the denied calls](#read-the-denied-calls) in the JSON output, and change the rules when one is a command the role needs.

Every launch keeps the hooks on. The locked-test guard applies to the role, and the stop gate stands down for these four roles so the run ends with its report.

### Try a read-only preflight first

A short run with the role's own rules that runs only `dir`, `status` and `check-locks`. It changes nothing. Run the role's launch from [Rules per role](#rules-per-role) with this prompt. For the reviewer, leave out the `--json-schema` line: with it, the output of the commands comes back inside a verdict with `pass: false`, which looks like a failed preflight.

```bash
PROMPT=$(cat <<EOF
This is a permission check the caller set up on purpose. Run these three commands, one command per line, and nothing else. Then show what each one printed.
node "$LW" dir
node "$LW" status
node "$LW" check-locks
EOF
)
```

Start the role for real only when the preflight passes: no call was [denied](#read-the-denied-calls), and the result shows the output of all three commands. A role can answer without running them. Otherwise, fix the rule for any denied call and run the preflight again. Read the result text with:

```bash
node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).result' < "$OUT/run.json"
```

### Read the denied calls

Each launch asks for `--output-format json`. The result lists every refused call under `permission_denials`; an empty list means nothing was refused:

```bash
node -pe 'JSON.stringify(JSON.parse(require("fs").readFileSync(0, "utf8")).permission_denials, null, 2)' < "$OUT/run.json"
```

A rule matches the exact text of the command. Give one command per line, with no trailing punctuation: `check-locks .` is refused by the state tool and does not match the `check-locks` rule, so the call is denied.

## Rules per role

Each launch writes its JSON output to `$OUT/run.json`. Rules that take arguments end in `:*`, which allows the command followed by anything. Every state tool command is allowed in two forms, quoted and unquoted, because an agent may type the path either way; the single quotes around the quoted rules close around `$LW` so that the shell inserts the path. Each launch therefore runs in a subshell that splits only at line ends and does not expand wildcards, so a space in the state tool path does not cut a quoted rule in two. The check commands are the example repo's: replace `npm run format:check`, `npm run typecheck`, `npm test` and `npx vitest run` (one test file) with the commands from your task file's `checks` line and your test runner.

### scout

Read-only. It reads files, reads git history and runs the repo's test commands, plus `probe.mjs` (next to the state tool), the small command it runs before it calls a check blocked. Add `WebSearch` and `WebFetch` only when the goal needs the web.

```bash
( IFS=$'\n'; set -f
claude -p --agent loopwright-scout --output-format json \
  --allowedTools "Read" "Grep" "Glob" \
  'Bash(node "'$LW'" dir)' "Bash(node $LW dir)" \
  'Bash(node "'$LW'" status)' "Bash(node $LW status)" \
  'Bash(node "'$LW'" check-locks)' "Bash(node $LW check-locks)" \
  'Bash(node "'${LW%/*}'/probe.mjs")' "Bash(node ${LW%/*}/probe.mjs)" \
  "Bash(git diff:*)" "Bash(git status:*)" "Bash(git log:*)" "Bash(git show:*)" "Bash(git blame:*)" \
  "Bash(npm test:*)" "Bash(npx vitest run:*)" \
  --disallowedTools "Edit" "Write" "MultiEdit" "NotebookEdit" \
  -- "$PROMPT" < /dev/null > "$OUT/run.json" )
```

### tester

Reads its starting context (`context tester`, and `show` for a left-out item), edits and writes test files, runs the checks and the formatter, then locks the tests. For the tester, `lock` and `unlock` work only in the Test stage. The tester runs `probe.mjs` too.

```bash
( IFS=$'\n'; set -f
claude -p --agent loopwright-tester --output-format json \
  --allowedTools "Read" "Grep" "Glob" "Edit" "Write" \
  'Bash(node "'$LW'" dir)' "Bash(node $LW dir)" \
  'Bash(node "'$LW'" status)' "Bash(node $LW status)" \
  'Bash(node "'$LW'" check-locks)' "Bash(node $LW check-locks)" \
  'Bash(node "'$LW'" context tester)' "Bash(node $LW context tester)" \
  'Bash(node "'$LW'" show:*)' "Bash(node $LW show:*)" \
  'Bash(node "'$LW'" lock:*)' "Bash(node $LW lock:*)" \
  'Bash(node "'$LW'" unlock:*)' "Bash(node $LW unlock:*)" \
  'Bash(node "'${LW%/*}'/probe.mjs")' "Bash(node ${LW%/*}/probe.mjs)" \
  "Bash(git diff:*)" "Bash(git status:*)" "Bash(git log:*)" \
  "Bash(npm run format:check)" "Bash(npm run format)" "Bash(npm run typecheck)" "Bash(npm test:*)" "Bash(npx vitest run:*)" \
  -- "$PROMPT" < /dev/null > "$OUT/run.json" )
```

### implementer

Reads its starting context, edits source and its own tests, runs the checks, records work items and saves its report, which you read afterwards with `node "$LW" saved report`. It runs `probe.mjs` too. It is never allowed `lock`, `unlock`, `stage` or `reopen`, and it gets one deny rule for each locked test, so it cannot edit or overwrite one even when the hooks are off or not installed (the `Edit` rule also stops `Write` on that path). The locked tests come from `lockedTests` in `status`, as paths relative to the worktree root, and a deny rule beats an allow rule. Each path stays one rule, also with a space or a line break in it: the paths go from `node` to the shell through `$OUT/locked`, separated by NUL characters. Claude Code does not read `[`, `]`, `\` or `)` in a rule as that character, so each of them in the absolute path, the checkout folder included, is written as `?`, which stands for any one character. Such a rule may also block a file with an almost identical name: the rule for `tests/[id].test.ts` blocks `tests/xidx.test.ts` too. A task with no locked tests, such as a small one, gets no deny rule; the launch stops only when `status` fails or its locked tests cannot be read:

```bash
STATUS=$(node "$LW" status) || exit 1
printf '%s' "$STATUS" | node -e 'const { lockedTests } = JSON.parse(require("fs").readFileSync(0, "utf8"));
if (!lockedTests.every((t) => typeof t.path === "string" && t.path)) throw new Error("lockedTests: an entry has no path");
for (const t of lockedTests) process.stdout.write(`${process.argv[1]}/${t.path}\0`.replace(/[[\]\\)]/g, "?"))' "${ROOT#/}" > "$OUT/locked" || exit 1
DENY=()
while IFS= read -r -d '' TEST; do
  [ -n "${DENY-}" ] || DENY=(--disallowedTools)
  DENY+=("Edit(//$TEST)")
done < "$OUT/locked" || exit 1

( IFS=$'\n'; set -f
claude -p --agent loopwright-implementer --output-format json \
  --allowedTools "Read" "Grep" "Glob" "Edit" "Write" "MultiEdit" \
  'Bash(node "'$LW'" dir)' "Bash(node $LW dir)" \
  'Bash(node "'$LW'" status)' "Bash(node $LW status)" \
  'Bash(node "'$LW'" check-locks)' "Bash(node $LW check-locks)" \
  'Bash(node "'$LW'" context implementer)' "Bash(node $LW context implementer)" \
  'Bash(node "'$LW'" show:*)' "Bash(node $LW show:*)" \
  'Bash(node "'$LW'" save report:*)' "Bash(node $LW save report:*)" \
  'Bash(node "'$LW'" mark:*)' "Bash(node $LW mark:*)" \
  'Bash(node "'$LW'" add work-item:*)' "Bash(node $LW add work-item:*)" \
  'Bash(node "'$LW'" edit:*)' "Bash(node $LW edit:*)" \
  'Bash(node "'${LW%/*}'/probe.mjs")' "Bash(node ${LW%/*}/probe.mjs)" \
  "Bash(git diff:*)" "Bash(git status:*)" "Bash(git log:*)" "Bash(git ls-files:*)" \
  "Bash(npm run format:check)" "Bash(npm run typecheck)" "Bash(npm test:*)" "Bash(npx vitest run:*)" \
  ${DENY[@]+"${DENY[@]}"} \
  -- "$PROMPT" < /dev/null > "$OUT/run.json" ) && CLAUDE_EXIT=0 || CLAUDE_EXIT=$?
```

The deny rules start with `//`, which Claude Code reads as an absolute path from the filesystem root. `exit 1` stops a script; in an interactive shell, stop by hand when a line with it fails.

Claude Code can refuse `save report` in a headless session, for example when the report holds a quote directly after an opening brace (`{"`). The refused report is then in `permission_denials`, so save it from there after the run. This changes nothing when no `save report` call was refused:

```bash
node -e 'const { permission_denials = [] } = JSON.parse(require("fs").readFileSync(0, "utf8") || "{}");
const call = permission_denials.map((d) => d.tool_input.command?.trimEnd().split("\n") ?? []).findLast((l) => l[0]?.includes(" save report "));
if (call) process.stdout.write(call.slice(1, -1).join("\n"))' < "$OUT/run.json" > "$OUT/refused-report" || exit 1
[ ! -s "$OUT/refused-report" ] || node "$LW" save report < "$OUT/refused-report" || exit 1
[ "$CLAUDE_EXIT" = 0 ] || exit "$CLAUDE_EXIT"
```

### reviewer

Judges the change and returns its verdict in the JSON of `schemas/verdict.json`. It does not save it: Claude Code refuses `save findings` with that JSON in a headless session, so you save it after the run. Every file edit tool is denied. `review-diff` takes arguments (`--base`, `--stat`, paths), so its rule is a prefix rule. The reviewer runs `probe.mjs` too. It reads the starting context of a blind pass or a change review; those two rules are exact, because a prefix rule would also allow `--pass second`, which prints the implementer's report.

Its prompt opens with what it may not read and holds no task file path:

```bash
PROMPT="Do not open the task file, its task folder or the files under .loopwright/saved/: your starting context holds what you may see of them. $HOW The caller saves your result, so do not save it yourself."
```

The launch runs with that prompt. For a preflight, keep the preflight prompt and skip the block above:

```bash
( IFS=$'\n'; set -f
claude -p --agent loopwright-reviewer --output-format json \
  --json-schema "$(cat "$(dirname "$LW")/../schemas/verdict.json")" \
  --allowedTools "Read" "Grep" "Glob" \
  'Bash(node "'$LW'" dir)' "Bash(node $LW dir)" \
  'Bash(node "'$LW'" status)' "Bash(node $LW status)" \
  'Bash(node "'$LW'" check-locks)' "Bash(node $LW check-locks)" \
  'Bash(node "'$LW'" context reviewer --pass blind)' "Bash(node $LW context reviewer --pass blind)" \
  'Bash(node "'$LW'" context reviewer --pass change)' "Bash(node $LW context reviewer --pass change)" \
  'Bash(node "'$LW'" show:*)' "Bash(node $LW show:*)" \
  'Bash(node "'$LW'" fingerprint)' "Bash(node $LW fingerprint)" \
  'Bash(node "'$LW'" review-diff:*)' "Bash(node $LW review-diff:*)" \
  'Bash(node "'${LW%/*}'/probe.mjs")' "Bash(node ${LW%/*}/probe.mjs)" \
  "Bash(git diff:*)" "Bash(git status:*)" "Bash(git log:*)" \
  "Bash(npm run format:check)" "Bash(npm run typecheck)" "Bash(npm test:*)" "Bash(npx vitest run:*)" \
  --disallowedTools "Edit" "Write" "MultiEdit" "NotebookEdit" \
  -- "$PROMPT" < /dev/null > "$OUT/run.json" )
```

Save the verdict from the result. A run without a verdict is refused, also one whose reviewer [could not load its starting context](enforcement.md#starting-context-and-saved-texts), and the findings saved before stay:

```bash
node -pe 'JSON.stringify(JSON.parse(require("fs").readFileSync(0, "utf8")).structured_output)' < "$OUT/run.json" | node "$LW" save findings || exit 1
```

## Codex launches (WIP)

`codex exec` cannot start a session as one of loopwright's agents, so a launch passes the role's instructions (the `developer_instructions` in the installed `loopwright-<role>.toml`), its model and its effort itself. Codex also cannot hold a role to exact commands: the sandbox limits where a command writes, not which command runs, and it cannot keep one file in the worktree read-only. So the caller [checks after each run](#check-what-the-role-changed) what the role changed.

The launches were run for real on Codex CLI 0.179.0 with `gpt-6-luna`, without approving the hooks in `/hooks`. The implementer and reviewer launches ran with loopwright's hooks loaded, with Codex's hook trust check switched off instead. The scout and tester launches ran without hooks. Those runs, and two more implementer runs that tried to edit a locked test, one with hooks and one without, showed:

- With hooks, the locked-test guard blocked an `apply_patch` edit of a locked test. Without them the same edit went through, and `check-locks` reported it afterwards. The guard does not see a shell command that writes a file, so only `check-locks` catches that.
- Without network access, check commands that start child processes can be denied or report less inside `workspace-write`: `node --test` named the failing test file, not the failing test or its assertion.
- Without network access, `lw.mjs fingerprint` never returned inside the sandbox. The launches below call it only outside.

So the tester, implementer and reviewer launches allow network access inside the sandbox (`-c sandbox_workspace_write.network_access=true`); the runs above did not have it, and the setting was tried with `codex sandbox` only. With it, a command the role runs can send data over the network. The scout's read-only launch stays without it. A check the sandbox still blocks is named as blocked in the role's report, or in `blockedChecks` of the reviewer's verdict. From the tester, implementer or reviewer, run it outside the sandbox only when it is a command on your task file's `checks` line or a narrower form of one, such as a single test file. A role wrote any other command, so read it and decide yourself. A check the scout reports as blocked stays unknown: do not run it outside the sandbox, and do not take it as evidence of the bug.

### Prepare a Codex launch

Trust the project and approve loopwright's hooks in `/hooks` first; see [Codex trust step (WIP)](enforcement.md#codex-trust-step-wip). Until then a launch runs without them. Then do steps 1 and 2 of [Launch a role](#launch-a-role), and name the agent files, the model and the prompt:

```bash
AGENTS="$HOME/.codex/agents"     # global install
# AGENTS="$ROOT/.codex/agents"   # repo-mode install: use this line instead
MODEL=gpt-6.3-astra              # any model that `codex debug models` lists
PROMPT="Task file: $ROOT/.loopwright/$(node "$LW" status | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).task')"
```

### Codex launch per role

Each launch sets `LOOPWRIGHT_ROLE` to its role, so the stop gate lets the session end with its report. `approval_policy=never` denies what the sandbox does not allow instead of asking, and `< /dev/null` keeps `codex exec` from waiting for more input. The events go to `$OUT/run.jsonl` and the role's last message to `$OUT/report.txt`.

The scout only reads:

```bash
ROLE_TEXT=$(sed "1,/^developer_instructions = '''\$/d; /^'''\$/,\$d" "$AGENTS/loopwright-scout.toml")
LOOPWRIGHT_ROLE=scout codex exec --json -o "$OUT/report.txt" \
  -m "$MODEL" -c model_reasoning_effort="$(node "$LW" effort scout)" \
  -c developer_instructions="${ROLE_TEXT:?no role instructions}" \
  -c approval_policy=never --sandbox read-only \
  "$PROMPT" < /dev/null > "$OUT/run.jsonl" && CODEX_EXIT=0 || CODEX_EXIT=$?
```

The tester writes and locks the tests:

```bash
ROLE_TEXT=$(sed "1,/^developer_instructions = '''\$/d; /^'''\$/,\$d" "$AGENTS/loopwright-tester.toml")
LOOPWRIGHT_ROLE=tester codex exec --json -o "$OUT/report.txt" \
  -m "$MODEL" -c model_reasoning_effort="$(node "$LW" effort tester)" \
  -c developer_instructions="${ROLE_TEXT:?no role instructions}" \
  -c approval_policy=never --sandbox workspace-write \
  -c sandbox_workspace_write.network_access=true \
  "$PROMPT" < /dev/null > "$OUT/run.jsonl" && CODEX_EXIT=0 || CODEX_EXIT=$?
```

The implementer edits the code:

```bash
ROLE_TEXT=$(sed "1,/^developer_instructions = '''\$/d; /^'''\$/,\$d" "$AGENTS/loopwright-implementer.toml")
LOOPWRIGHT_ROLE=implementer codex exec --json -o "$OUT/report.txt" \
  -m "$MODEL" -c model_reasoning_effort="$(node "$LW" effort implementer)" \
  -c developer_instructions="${ROLE_TEXT:?no role instructions}" \
  -c approval_policy=never --sandbox workspace-write \
  -c sandbox_workspace_write.network_access=true \
  "$PROMPT" < /dev/null > "$OUT/run.jsonl" && CODEX_EXIT=0 || CODEX_EXIT=$?
```

The reviewer returns a verdict in the JSON of `schemas/verdict.json`. It runs checks, so its sandbox can write; the first line records the working tree to compare afterwards. Its prompt replaces the one above, because it opens with what the reviewer may not read and holds no task file path:

```bash
BEFORE=$(git status --porcelain && node "$LW" fingerprint) || exit 1
PROMPT="Do not open the task file, its task folder or the files under .loopwright/saved/: your starting context holds what you may see of them. The caller saves your result, so do not save it yourself."
ROLE_TEXT=$(sed "1,/^developer_instructions = '''\$/d; /^'''\$/,\$d" "$AGENTS/loopwright-reviewer.toml")
LOOPWRIGHT_ROLE=reviewer codex exec --json -o "$OUT/report.txt" \
  --output-schema "$(dirname "$LW")/../schemas/verdict.json" \
  -m "$MODEL" -c model_reasoning_effort="$(node "$LW" effort reviewer)" \
  -c developer_instructions="${ROLE_TEXT:?no role instructions}" \
  -c approval_policy=never --sandbox workspace-write \
  -c sandbox_workspace_write.network_access=true \
  "$PROMPT" < /dev/null > "$OUT/run.jsonl" && CODEX_EXIT=0 || CODEX_EXIT=$?
```

### Check what the role changed

After every run, check the locked tests. The command exits 1 and lists each locked test that changed or is gone, and the script stops there:

```bash
node "$LW" check-locks || exit 1
```

The reviewer must change nothing, so after its run also compare `git status` and the fingerprint with what you recorded before the launch. The script exits 1 on any difference, and when either record cannot be taken. The fingerprint catches a further edit to a file that `git status` already listed:

```bash
AFTER=$(git status --porcelain && node "$LW" fingerprint) || exit 1
[ "$BEFORE" = "$AFTER" ] || { echo "the reviewer changed the working tree" >&2; exit 1; }
```

Last, stop the script when `codex exec` itself failed. Each launch keeps its exit status in `CODEX_EXIT` instead of stopping there, so the checks above also run after a failed run, which may already have changed files:

```bash
[ "$CODEX_EXIT" = 0 ] || exit "$CODEX_EXIT"
```

After a reviewer run that passed every check above, save its verdict:

```bash
node "$LW" save findings < "$OUT/report.txt" || exit 1
```

### Read the denied commands

A run with a denied command still exits 0, so read the events. A denied command is a failed `command_execution` item with the output `Command denied by sandbox`:

```bash
node -e 'for (const line of require("fs").readFileSync(0, "utf8").trim().split("\n")) { const { item } = JSON.parse(line); if (item?.type === "command_execution" && item.status === "failed" && item.aggregated_output.includes("Command denied by sandbox")) console.log(item.command) }' < "$OUT/run.jsonl"
```

## pi launches (WIP)

`pi` has no option that starts a session as one of loopwright's agents, so a launch passes the role's instructions, tools, model and effort itself. `--tools` limits which tools a role has, but pi cannot limit a role to certain shell commands: a role with `bash` can run any command and write any file with it. So the caller checks the locked tests and the working tree [before](#prepare-a-pi-launch) and [after](#check-what-the-role-did-in-pi) each run.

The launches were run on pi 1.12.0, with a global and with a repo install, and with a scripted model instead of a real one. The tester, implementer and reviewer launches load loopwright's protection for their role. In the implementer's run in Build it blocked an edit of a locked test, and the stop gate let that run and the reviewer's run in Review end with their reports. The locked-test guard does not see a shell command that writes a file, so only `check-locks` catches that.

### Prepare a pi launch

You need pi 1.11.0 or later with access to a model. Do steps 1 and 2 of [Launch a role](#launch-a-role), then name the installed pi files and the prompt:

```bash
AGENTS="$HOME/.pi/agent/agents"                  # global install
GUARD="$HOME/.pi/agent/extensions/loopwright"
# AGENTS="$ROOT/.pi/agents"                      # repo-mode install: use these two lines instead
# GUARD="$ROOT/.pi/extensions/loopwright"
PROMPT="Task file: $ROOT/.loopwright/$(node "$LW" status | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).task')"
```

Directly before each launch, check that the locked tests are unchanged and record the working tree:

```bash
node "$LW" check-locks || exit 1
BEFORE=$(git status --porcelain && node "$LW" fingerprint) || exit 1
```

### pi launch per role

`-ne`, `-ns` and `-np` leave out your other extensions, skills and prompt templates, and `-e` then loads the one protection the role needs, also when pi does not trust the project. pi stops before the model runs when that file is missing. `lw.mjs model` prints the model [`models.pi`](configuration.md) names for the role; when it prints none, pi uses your default model. The role's last message goes to `$OUT/report.txt`.

The scout only reads, so it has no edit tools and needs no protection:

```bash
MODEL=$(node "$LW" model scout --tool pi) || exit 1
sed '1,/^---$/d' "$AGENTS/loopwright-scout.md" > "$OUT/role.md" || exit 1
pi -p --no-session -ne -ns -np \
  --tools read,grep,find,bash \
  ${MODEL:+--model "$MODEL"} --thinking "$(node "$LW" effort scout)" \
  --append-system-prompt "$OUT/role.md" \
  "$PROMPT" < /dev/null > "$OUT/report.txt" && PI_EXIT=0 || PI_EXIT=$?
```

The tester writes and locks the tests:

```bash
MODEL=$(node "$LW" model tester --tool pi) || exit 1
sed '1,/^---$/d' "$AGENTS/loopwright-tester.md" > "$OUT/role.md" || exit 1
pi -p --no-session -ne -ns -np -e "$GUARD/tester.js" \
  --tools read,grep,find,edit,write,bash \
  ${MODEL:+--model "$MODEL"} --thinking "$(node "$LW" effort tester)" \
  --append-system-prompt "$OUT/role.md" \
  "$PROMPT" < /dev/null > "$OUT/report.txt" && PI_EXIT=0 || PI_EXIT=$?
```

The implementer edits the code and saves its report, which `node "$LW" saved report` prints afterwards:

```bash
MODEL=$(node "$LW" model implementer --tool pi) || exit 1
sed '1,/^---$/d' "$AGENTS/loopwright-implementer.md" > "$OUT/role.md" || exit 1
pi -p --no-session -ne -ns -np -e "$GUARD/implementer.js" \
  --tools read,grep,find,edit,write,bash \
  ${MODEL:+--model "$MODEL"} --thinking "$(node "$LW" effort implementer)" \
  --append-system-prompt "$OUT/role.md" \
  "$PROMPT" < /dev/null > "$OUT/report.txt" && PI_EXIT=0 || PI_EXIT=$?
```

The reviewer returns its verdict as JSON. Its prompt replaces the one above, because it opens with what the reviewer may not read and holds no task file path:

```bash
PROMPT="Do not open the task file, its task folder or the files under .loopwright/saved/: your starting context holds what you may see of them. The caller saves your result, so do not save it yourself."
MODEL=$(node "$LW" model reviewer --tool pi) || exit 1
sed '1,/^---$/d' "$AGENTS/loopwright-reviewer.md" > "$OUT/role.md" || exit 1
pi -p --no-session -ne -ns -np -e "$GUARD/reviewer.js" \
  --tools read,grep,find,bash \
  ${MODEL:+--model "$MODEL"} --thinking "$(node "$LW" effort reviewer)" \
  --append-system-prompt "$OUT/role.md" \
  "$PROMPT" < /dev/null > "$OUT/report.txt" && PI_EXIT=0 || PI_EXIT=$?
```

### Check what the role did in pi

After every run, check the locked tests. The script stops when one changed or is gone:

```bash
node "$LW" check-locks || exit 1
```

The scout and the reviewer must change nothing, so after their runs also compare the working tree with what you recorded before the launch:

```bash
AFTER=$(git status --porcelain && node "$LW" fingerprint) || exit 1
[ "$BEFORE" = "$AFTER" ] || { echo "the role changed the working tree" >&2; exit 1; }
```

Last, stop the script when pi itself failed. The launch keeps its exit status in `PI_EXIT`, so the checks above also run after a failed run:

```bash
[ "$PI_EXIT" = 0 ] || exit "$PI_EXIT"
```

After a reviewer run that passed every check above, save its verdict. A result that is no verdict is refused:

```bash
node "$LW" save findings < "$OUT/report.txt" || exit 1
```
