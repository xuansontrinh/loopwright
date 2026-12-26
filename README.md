# loopwright

Make your AI coding agent plan, test, build and review like a careful team: a **Plan → Test → Build → Review → Done** workflow (Test is skipped for small feature tasks, and Review loops back to Build until it passes), installed into your repo as skills, subagents and hooks. `/loopwright-explore` also writes a verified walkthrough of a codebase you are new to.

## Why

Left alone, coding agents:

- bake silent assumptions into the plan,
- write tests that fit their own code,
- grade their own work,
- forget agreed decisions after context compaction.

loopwright counters each of these:

- **Assumption ledger**: every assumption is stated; high-impact ones are asked one at a time.
- **Isolated contexts**: the tester never sees the implementation; the reviewer starts blind.
- **Enforced gates**: hooks block edits to locked tests and block finishing without a passing review.
- **You have the final say**: insist on something a rule refuses and you get one warning (what could go wrong, a safer way); after your yes the agent does it.
- **No document sprawl**: one short task file per task, with a folder next to it for details and finished work, kept locally. Durable lessons go to your `AGENTS.md` only with your approval.

## Quick start

You need Node >= 22.14 and a git repository.

```bash
cd your-repo
npx loopwright init
```

Then open Claude Code in the repo and run:

```text
/loopwright-flow  add rate limiting to the login endpoint
```

The agent scouts your repo, asks you about its high-impact assumptions, and then walks the task through Test, Build, Review and Done, stopping wherever you need to decide. loopwright commits only after you approve, and by default only on a [working branch](docs/configuration.md#where-commits-are-made). It pushes, opens a PR or changes anything else on your remote only when you ask and say yes. You have the final say: a dangerous request, such as a force push or a commit on a blocked branch, gets one warning, and then the agent does what you chose.

`init` writes skills, subagents, hooks and a local `.loopwright/` folder. Commit the result to share it with your team, or use `npx loopwright init --global` to install into your home directory instead. See [Installation](docs/installation.md) for flags and the exact files written.

## How it works

The stages run in order, but the path depends on the task's size (its *tier*) and a failed review loops back to Build.

```mermaid
flowchart TD
    goal(["Your goal or spec"]) --> plan["Plan<br/>scout the repo, assumption ledger,<br/>you confirm tier, checks and criteria"]
    plan --> tier{"Tier"}
    tier -- "small feature" --> build
    tier -- "small fix" --> test
    tier -- "standard" --> test["Test<br/>tester writes and locks acceptance tests"]
    tier -- "large" --> slices["Split into slices<br/>each runs Test, Build, Review,<br/>then one whole-branch review"]
    test --> build["Build<br/>implementer makes the tests pass"]
    build --> review{"Review<br/>separate reviewer: passes?"}
    review -- "blocking findings, rounds left" --> build
    review -- "fix-round cap reached" --> you{{"You decide"}}
    review -- "pass" --> done["Done<br/>AGENTS.md proposals, commit and PR draft"]
    slices -.-> done
    done --> commit(["You approve the commit"])
```

- **Plan** runs in your session. Plan first restates your goal for you to confirm or correct. A read-only scout then maps the repo, then you answer the high-impact questions one at a time (work beyond your goal is kept or saved as a stub, your choice) and confirm the plan. Nothing is built before that.
- **Test** (standard, large, and every fix): a tester subagent, which never sees the implementation, writes acceptance tests from your confirmed criteria and locks them.
- **Build**: an implementer subagent makes the locked tests pass. Small feature tasks skip Test, so the implementer writes the tests; a fix never skips it.
- **Review**: a reviewer that starts blind runs your checks, confirms the locked tests are untouched, and reports only proven findings. Blocking findings, such as a problem normal use would run into or a requirement whose ordinary case fails, send the task back to Build, up to 3 rounds by default, and after a fix, later rounds check only what changed. Findings it cannot confirm come to you to fix or dismiss. Minor findings (unlikely cases, cleanup, weak tests) come to you once, as one list to pick from.
- **Done**: proposes `AGENTS.md` updates and drafts the commit and PR message. You approve each change, and then the local commit (also after each slice of a large task).

Each task's goal, decisions, criteria and review log live in `.loopwright/tasks/<date>-<HH-MM>-<title>.md` and the folder next to it. For the large-tier slice loop, step-by-step Plan and Review charts, and every point where loopwright waits for you, see [Workflow in detail](docs/workflow.md).

### Commands

Run a single stage, or the whole loop with `flow`. In Codex, use `$` instead of `/`; in pi, write `/skill:loopwright-flow`, and the other skills the same way.

| Command | Does |
|---|---|
| `/loopwright-flow` | Run or resume the whole loop, stopping wherever you must decide |
| `/loopwright-fix` | Fix a bug: a repro test is locked first, then the root cause is fixed |
| `/loopwright-park` | Capture work found mid-task as a startable stub, without growing the current task |
| `/loopwright-explore` | Understand an unfamiliar codebase: a verified walkthrough, written under `.loopwright/` |
| `/loopwright-plan` | Plan stage |
| `/loopwright-test` | Test stage |
| `/loopwright-build` | Build stage |
| `/loopwright-review` | Review stage |
| `/loopwright-done` | Done stage |

## Support

| Feature | Claude Code | Codex | Junie CLI | pi |
|---|---|---|---|---|
| Skills install | Supported, tested | WIP: installed, not tested end-to-end | WIP: reads `.agents/skills` | WIP: reads `.agents/skills` |
| Subagents (scout, tester, implementer, reviewer) | Supported, tested | WIP: installed, not tested end-to-end | WIP: `.junie/agents` | WIP: `.pi/agents`; needs an extension that starts them |
| Hook enforcement (locked-test guard, stop gate, context restore, plus compaction instructions and the question check on Claude Code only) | Supported, tested | WIP: installed, not tested end-to-end | Experimental (`--experimental junie-hooks`, Early Access) | WIP: as a pi extension, `.pi/extensions/loopwright` |
| Plain-words rules for messages to you | Supported | WIP: installed, not tested end-to-end | WIP: reads `.agents/skills` | WIP: reads `.agents/skills` |
| Structured questions | `AskUserQuestion` | Plain-text fallback (numbered options) | Plain-text fallback | Plain-text fallback (numbered options) |
| Codex as the reviewer instead of the Claude reviewer (falls back to Claude; see `crossAgentReview`) | Supported; untested on Windows, where a failure falls back to the Claude reviewer | Not applicable | Not supported | Not supported |
| Cross-agent review (an extra review through `claude -p`; see `crossAgentReview`) | Supported, tested | WIP: untested | WIP: untested | WIP: untested |
| Global install | Supported, tested | WIP: installed, not tested end-to-end | WIP: `~/.junie/agents` | WIP: `~/.pi/agent` |

Codex, Junie CLI and pi support is work in progress.

- **Codex**: behavior was derived from Codex source and CLI help; no real Codex session has been run against loopwright yet. Expect rough edges.
- **Junie CLI**: its hooks are Early Access. Subagents are installed with per-role models from `models.junie` (default: scout `opus`, tester and implementer `sonnet`, reviewer `gpt`, so the review comes from a different vendor than the code). If your Junie plan cannot use a model, the stage skills retry the subagent without a model (Junie's default).
- **pi** (1.11.0 or later): the protections were checked in the real pi with a scripted model; no real model has run the workflow yet.
  - Start it with `/skill:loopwright-flow add rate limiting to the login endpoint`.
  - pi starts the helper agents through an extension, such as [`subagents`](https://github.com/xuansontrinh/pi-extensions). Without one, the workflow stops before the first helper.
  - After a repo install, start pi in the repo's top folder and trust the project; otherwise [nothing is enforced](docs/enforcement.md#pi-protections-wip).
  - The helpers run on GPT models by default. [Configuration](docs/configuration.md#helper-models-in-pi-wip) has a setup with Claude helpers to copy.

## Learn more

- [Installation](docs/installation.md): flags, files written, update, uninstall, worktrees.
- [Configuration](docs/configuration.md): models, fix rounds, cross-agent review, effort profiles (`lean`, `balanced`, `thorough`, `deep`; set with `--profile`), experimental features.
- [Workflow in detail](docs/workflow.md): the full flow with charts: slices, the Plan and Review stages, and where it waits for you.
- [Enforcement and its limits](docs/enforcement.md): what the hooks block, and what they cannot.
- [Start a role from another tool](docs/headless-launch.md): the permission rules for running one role headless with `claude -p --agent`, launches on Codex and pi (WIP), and how to see denied calls.
- [Dogfood checklist](docs/dogfood-checklist.md): a manual end-to-end test run.

## Contributing

See [CLAUDE.md](CLAUDE.md) for the project layout and conventions, [writing documentation guidelines](docs/writing-documentation-guidelines.md) before editing docs, and [Releasing](docs/releasing.md) for maintainers.

## License

MIT
