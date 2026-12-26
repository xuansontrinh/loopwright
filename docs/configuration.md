# Configuration

`.loopwright/config.json` is created with these defaults (by `init`, or by the first task start) and never overwritten. `init`/`update` render the model settings into the generated agent files, so re-run `update` after editing.

Global installs read `~/.config/loopwright/config.json` if you create it (it is optional and not written by `init --global`): its model settings go into the global agent files, and it seeds the `config.json` of each repo's new `.loopwright/`.

```json
{
  "maxFixRounds": 3,
  "crossAgentReview": "codex",
  "docsDir": "docs/agents",
  "protectedBranches": [],
  "models": {
    "claude": { "scout": "opus", "tester": "sonnet", "implementer": "sonnet", "reviewer": "opus" },
    "codex":  { "scout": "inherit", "tester": "inherit", "implementer": "inherit", "reviewer": "astra" },
    "junie":  { "scout": "opus", "tester": "sonnet", "implementer": "sonnet", "reviewer": "gpt" },
    "pi":     { "scout": "sol", "tester": "sol", "implementer": "sol", "reviewer": "astra" },
    "crossAgentReviewer": { "claude": "opus", "codex": "astra" }
  }
}
```

- `maxFixRounds`: default fix-round cap; Plan may propose a lower one per task.
- `crossAgentReview`: `"off"`, `"codex"` or `"claude"`; the default for new installs is `"codex"` (an existing `config.json` keeps the value it has, and a missing key counts as `"codex"`). On Claude Code, `"codex"` makes Codex write the review verdict instead of the Claude reviewer when the Codex CLI is installed and `codex doctor` shows credentials and the provider fine; otherwise the Claude reviewer runs as a fallback, and so it does for a pass where Codex fails, times out (20 minutes), or returns invalid output. Codex reviews in the same worktree as the Claude reviewer, in a workspace-write sandbox with network access on, so check commands work. loopwright compares the same per-file list as the review fingerprint (files that differ from the base commit, by content, including files inside submodules and nested repos), the task file, and the state's stage, base commit, locked tests and verdict before and after the run; if Codex changed any of them its verdict is dropped, the changed files are shown by their path from the repository root, and the Claude reviewer reviews that pass instead. Files git ignores, such as build output, are not compared. Each review log round line names the reviewer that ran. On Codex, Junie and pi, `"codex"` adds no extra pass; `"claude"` runs the same reviewer prompt headlessly through `claude -p`, and a failing verdict from either reviewer blocks. A missing or failing CLI in that headless pass is skipped with a note in the review log.
  - Network access is on inside the sandbox for the Codex review run, because the sandbox's network block also stops Node from reading the output of a program it starts, which fails tests that pass outside it. The risk: a command Codex runs during the review can send what it reads over the network; where it can write stays limited by the sandbox. The setting is passed for that run only: it overrides `sandbox_workspace_write.network_access` in your Codex config, and your config file is not changed. A check the sandbox still blocks is run outside it before the review can pass (see [Review, step by step](workflow.md#review-step-by-step)).
- `models.crossAgentReviewer.codex`: the model Codex uses as the reviewer on Claude Code; the default is `astra`. A family name without a version (`astra`, `sol`, `terra`, `luna`) means the newest visible model of that family that `codex debug models` lists, so a newer astra model is picked up with no config change. A full model name such as `gpt-6.2-astra` is a pin: it is used as named when listed (even when a newer one is listed), which benchmarking needs. A pin that Codex no longer lists falls back to the newest listed model of its own family, and the Claude reviewer reviews instead (with the reason in the review log) when the family has no listed model. An install that wrote `gpt-6.2-astra` keeps it, because `update` never rewrites `config.json`: change it to `astra` to follow the newest model. `inherit` keeps Codex's own default model and checks nothing. The reasoning effort is the profile's reviewer effort, or the nearest lower one the chosen model supports.
- `models.codex.<role>`: the model of each Codex helper agent (scout, tester, implementer, reviewer); the default is `astra` for the reviewer and `inherit` for the scout, tester and implementer. It takes the same family names and pins as `models.crossAgentReviewer.codex`. `init` and `update` resolve a family name to the newest listed model of that family and write it into `.codex/agents/*.toml`, so agent files pick up a newer model only at the next `update`. `inherit` writes no model line. A full model name is written unchanged when no setting in `config.json` is a family name, and then Codex is not asked. When any setting is a family name (the default `astra` reviewer is one), Codex is asked once and a full model name that it no longer lists falls back to the newest listed model of its own family, or gets no model line when the family has no listed model; set every role to a full name or `inherit` to keep pins untouched. When Codex is missing, `codex debug models` fails, or the family has no listed model, the agent file gets no model line (Codex's own default) and install prints a warning naming the role and the reason; install never fails for this.
- `models.pi.<role>`: the model of each pi helper agent. A family name means the newest model of that family; see [Helper models in pi](#helper-models-in-pi-wip).
- `protectedBranches`: branch names, such as `release` or `develop`, where loopwright does not commit unless you choose to after a warning (default `[]`; a missing key counts as `[]`). See [Where commits are made](#where-commits-are-made).
- `docsDir`: where Done puts longer standards docs linked from `AGENTS.md`.
- `models`: per tool and role; tool-native aliases or full IDs, or `inherit` (the session model). Effort is not configured here: it comes only from the profile (see below). Old `models.<tool>.effort` and `models.crossAgentReviewer.effort` keys are ignored, with no validation and no error. Editing generated agent files directly counts as a user modification and is kept on update.

## Helper models in pi (WIP)

`models.pi` names one model for each helper agent:

- A family name, such as `sol`, `astra`, `opus` or `fable`: the newest model of that family that `pi --list-models` lists. It is looked up in the session each time a helper starts, so a newer model needs no config change and no `update`. When several providers offer that model, the main session's provider is used.
- A full model name, such as `openai/gpt-6.3-astra`: used as written. It is also written into the agent file, so run `update` after changing it.
- `inherit`: the main session's model.

When `pi` lists no model of a family in `models.pi`, that helper uses the main session's model, so the shipped default also works without GPT models. The model and the effort are passed with each helper start when the tool that starts helpers takes them.

For Claude helpers, with Opus for the scout, tester and implementer and Fable for the reviewer, put this into `.loopwright/config.json`:

```json
{
  "models": {
    "pi": { "scout": "opus", "tester": "opus", "implementer": "opus", "reviewer": "fable" }
  }
}
```

In an existing file, change or add only the `pi` line under `models`. `pi --list-models` has to list the Claude models, so log in to a provider that has them first.

Picking a pi helper's model is not tested on Windows; when the lookup fails there, the helper uses the main session's model.

## Where commits are made

loopwright commits locally, at the end of a slice of a large task and at Done, on a working branch unless you choose otherwise. `lw.mjs commit --prepare` and `lw.mjs commit` refuse on a blocked branch by default, before anything is added to git's index, and name the branch, the reason and a suggested branch name. A branch is blocked when it is:

- a detached HEAD;
- `main` or `master`;
- the remote's default branch, read from `refs/remotes/origin/HEAD` (not checked when there is no remote or no `origin/HEAD`);
- named in `protectedBranches`;
- protected on GitHub: the `gh` CLI reports a branch protection rule or an active ruleset rule that stops direct changes to it (pull request, update, required status checks, required deployments or merge queue). Rules that only block deletion, force pushes or unsigned commits do not count. Each `gh` request has a limit of about 10 seconds. A missing or signed-out `gh`, no network, or a remote that is not on GitHub skips this check, and the other rules decide.

A refused commit gets one warning with the reason, and you choose a new branch, committing on the blocked branch anyway, or skipping the commit. Only when you choose to commit there does the agent add `--on-blocked-branch` to `commit --prepare` and `commit`. `lw.mjs commit --check` prints the current branch and why it is blocked (`null` on a working branch) and changes nothing.

## Effort profiles

Efforts per role (scout / tester / implementer / reviewer); profiles never change models:

| Profile | Efforts | Use for |
| --- | --- | --- |
| `lean` | low / low / low / medium | trivial or mechanical changes |
| `balanced` | medium / medium / medium / high | most tasks (default) |
| `thorough` | high / high / high / high | cross-module or risky work |
| `deep` | xhigh / xhigh / xhigh / xhigh | major refactors, complex redesigns |

Rationale: implementation tolerates lower effort when acceptance tests pin the behavior, while review is the last gate, so on `lean` and `balanced` the reviewer sits one step above the others. `thorough` ties at `high`: a replay of past reviews found `xhigh` cost about twice as much for the same correctness findings. `deep` ties at `xhigh` because `max` is no better than `xhigh` in practice. On Claude Code, Plan recommends a profile per task in the goal restatement prompt, you confirm it, the scout runs at the profile chosen before it, and it is written as `profile:` in the task file; each subagent spawn passes that `effort` (falling back to the agent file's effort if the spawn rejects it), and Codex as the reviewer and the headless cross-agent reviewer follow the profile's reviewer effort. `npx loopwright init|update --profile <name>` sets the install-time default (recorded in the manifest, reused by `update`, used by Plan's fallback and the only setting Junie gets); there is no `profile` config key, `--profile` never writes `config.json`. Changing the profile needs `npx loopwright update --profile <name>`. Codex follows profiles at install time like Junie (`model_reasoning_effort` in `.codex/agents/*.toml`; still WIP and untested). Codex has no per-spawn effort, so the agent file wins, and the effort must be supported by the Codex model. In pi (WIP) the task's profile applies as on Claude Code when the tool that starts helpers takes an effort; otherwise the agent file's effort applies.

Caveat: profiles control subagents only. Your main-thread effort (Plan, and the orchestration of every stage) is whatever you set for the session, for example with `/effort`.

- Plan runs in your main thread, so it uses your session's model. Start the session on the model you want for planning.

## Experimental features

`init` and `update` take `--experimental <name>[,name]` (or `all`, which expands to the current names and records them). Features are unstable and may change or break. `update` keeps the recorded list; `--experimental ''` turns all off and removes their config blocks.

- `junie-hooks`: writes the loopwright hooks into Junie's `config.json` (`.junie/config.json` in repo mode, `~/.junie/config.json` with `--global`). Junie hooks are Early Access, and Junie ignores project-level hooks unless started with `--config-location`, for example `junie --config-location .junie`. The guard recognizes Junie's `apply_patch` edits only; hooks fail open.
