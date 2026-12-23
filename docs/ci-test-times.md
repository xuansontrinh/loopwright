# CI test times on Windows

Why the Windows tests run in two jobs, what makes them slow, and which speed changes were tried. For maintainers: read it before you change the test job in `.github/workflows/ci.yml` or the way the tests build git repositories.

The tests stay complete on Windows: no test is skipped there to save time.

## Where the Windows time goes

Before the changes below, the `npm test` step took 635 to 1043 s on Windows with Node 24 (8 runs), against about 3.5 minutes on Linux. The tests start many short programs, and starting a program is much slower on Windows. One full run (counted on Linux) started:

- about 40,400 git programs and 6,800 node programs;
- 20,602 of the git programs only to ask for the repository folder, at least 13,900 of them repeats within one command;
- the git programs that build about 1,660 identical repositories with one file.

Median time of one program start, or of one copy, in ms:

| Action | Windows | Windows, git without its launcher | Linux |
|---|---|---|---|
| `git init` | 64 | 50 | 3.4 |
| `git add` | 55 | 33 | 2.2 |
| `git commit` | 75 | 63 | 4.4 |
| `git rev-parse` | 33 | 23 | 1.6 |
| `node -e 0` | 39 | | 21 |
| Copy a repository with one commit and no sample hooks | 15 | | 0.8 |

Outside `npm test`, a Windows job spends about 28 s on setup. Removing the temp folder after the tests takes another 20 to 38 s.

## What CI and the tests do about it

- **Remembered git folder.** `gitTopLevel` in `content/hooks/lib.mjs` asks git once per folder while a process runs. A failed lookup is not remembered, because the folder can become a repository later.
- **Copied template repo.** `test/global-setup.ts` builds one repository per test run, and `makeRepo` and `makeBareRepo` copy it: about 15 ms on Windows instead of about 180 ms. The test repositories lack git's sample hooks, `.git/info/exclude` and `.git/description`, which no test uses. The empty `.git/hooks` folder stays, because commit tests write a hook there.
- **Git without its launcher.** On Windows, the `git` on PATH is a small program that starts the real `git.exe`. A step in `ci.yml` puts the folder of the real one first on PATH. It finds the folder through `git --exec-path`; when `git.exe` is not there, the job prints a notice and uses the launcher.
- **Two halves.** Each Windows job runs half of the test files, chosen by `vitest --shard`.

## Timings

### Whole CI jobs, before and after

CI now uses the remembered git folder, the copied template repo, git without its launcher, and two Windows halves. Time of a whole job in s, setup included, not corrected for machine speed. Each cell lists its runs in the same order:

| Job | Before (2 runs) | After, half 1/2 (3 runs) | After, half 2/2 (3 runs) |
|---|---|---|---|
| Windows, Node 22.14 | 1110, 1117 | 350, 382, 351 | 323, 269, 278 |
| Windows, Node 24 | 963, 1081 | 329, 278, 213 | 212, 293, 314 |
| Windows, Node 26 | 965, 1043 | 247, 243, 315 | 303, 324, 321 |

The slowest Windows job decides how long CI takes: it went from about 18.5 minutes (1110 and 1117 s) to about 6 (350, 382 and 351 s). The Linux jobs, still one per Node version, show no clear change: 180 to 262 s before, 170 to 222 s after.

### Each change on its own

Whole test suite in one job on GitHub's Windows runners, Node 24, commit c77abca plus a prototype of each change. Each cell lists its three runs in the same order. The ratio is the vitest time divided by the `format:check` time; compare the ratios, not the seconds.

| Variant | vitest, s | `format:check`, s | Median ratio | Change |
|---|---|---|---|---|
| Unchanged | 590, 660, 688 | 4.099, 5.141, 5.073 | 136 | |
| Remembered git folder | 478, 630, 769 | 4.133, 5.748, 7.272 | 110 | -19% |
| Copied template repo | 685, 873, 916 | 5.932, 15.572, 14.008 | not usable | |
| Both | 482, 603, 639 | 5.314, 6.341, 6.914 | 92 | -32% |
| Both, repeated | 461, 627, 660 | 5.051, 6.564, 7.479 | 91 | -33% |
| Both, 4 workers | 439, 601, 627 | 4.617, 5.748, 7.103 | 95 | -30% |
| Both, temp folder on D: | 380, 442, 622 | 4.35, 5.368, 7.234 | 86 | -37% |
| Both, temp folder on D:, 4 workers | 455, 596, 609 | 5.293, 7.029, 7.18 | 85 | -37% |
| Both, git without its launcher | 388, 424, 559 | 5.195, 5.677, 7.318 | 75 | -45% |
| Both, git without its launcher, temp folder on D: | 375, 493, 497 | 5.349, 7.083, 7.028 | 70 | -48% |
| Both, git without its launcher, temp folder on D:, 4 workers | 310, 498, 517 | 4.2, 7.092, 7.469 | 70 | -48% |

"Both" means the remembered git folder and the copied template repo. The template repo alone cannot be judged, because `format:check` was unusually slow in two of its three jobs. On top of the remembered folder it saves about 9 to 16%.

CI uses "Both, git without its launcher", split in two.

## How the times were measured

GitHub deletes job logs after a while, so this page keeps the numbers.

- **Each change on its own:** a temporary branch held one extra workflow that ran the suite once per variant and repeat (runs 51225058268 and 51225617250). GitHub shows every test suite job of these runs as failed: one test, the one that runs `format:check`, tripped on the unformatted benchmark file `exp/micro.mjs` on that branch. The timings still cover the whole suite.
- **Single program starts and copies:** run 51225340291 on the same branch.
- **Whole jobs, after:** a second temporary branch held the finished change and a trigger that ran `ci.yml` on it. Run 51231858363 ran three times on the same commit. All 27 jobs passed, each Windows half ran 170 or 169 of the 339 test files, and no job printed the notice about a missing `git.exe`.
- **Whole jobs, before:** two ordinary CI runs on `main` (51181163332 and 51223106710).

Neither branch was merged.

Machine speed differs a lot between Windows runners: the same code took from 478 to 769 s. `format:check` does the same work in every job, so its time shows how fast that machine is. The vitest time divided by it gives a ratio that can be compared between jobs. With three runs per variant, treat a difference of a few percent as noise.

To compare a later change, run the old and the new code on the same Node version, at least three times each, and compare the ratios.

## Why two Windows jobs

`vitest --shard` splits the files by a hash of their path, not by how long they take. Simulated with the file times from before the other changes:

| Jobs | Test time per job, s |
|---|---|
| 2 | 430, 434 |
| 3 | 319, 310, 235 |
| 4 | 232, 198, 262, 171 |

In the simulation, two halves come out even. On the runners the halves of one run differed by 6 to 117 s, but neither half was the slower one throughout: on Node 22.14 it was always 1/2, on Node 26 always 2/2. A third job shortens the slowest one much less than the second did, and every job repeats the setup. One CI run now starts 9 jobs instead of 6; the free GitHub plan runs 20 at once.

Both halves also run the type and formatting checks. That repeats about 10 s and keeps one list of steps for all jobs.

The step that runs the tests uses `shell: bash`. PowerShell, the default on Windows, may drop the `--` in `npm test -- --shard=1/2` (not checked); both halves would then run every file without an error.

Git's bash on the Windows runner already puts `ucrt64/bin`, the folder of the real `git.exe`, first on its own PATH (seen in run 51225340291). So `shell: bash` alone may already skip the launcher. The PATH step stays because it does not depend on the shell, and it prints a notice when `git.exe` moves.

## Rejected options

- **More shards.** With 3 or 4 jobs the gain per extra job shrinks, while each one repeats the setup and takes one of the 20 places.
- **Temp folder on D:.** Today the tests' temp folder is on C: and the checkout on D:, so the Windows runs cover loopwright and a project on different drives. With both on D: no test would cover that, to save about 20 s per job.
- **4 workers instead of vitest's default of 3.** No gain, see the timings.
- **`isolate: false`** (vitest reuses a process for several test files). vitest estimates a gain of 11 to 20 s per whole Windows run, about half of that per job after the split; locally the suite took 39 s instead of 41 s. Five tests in `test/helpers.test.ts` fail with it, and process-wide changes such as environment variables could leak from one test file into another.
- **Running loopwright commands in-process.** The tests start the real commands as separate programs, the way agents and hooks run them. In-process calls would no longer check exit codes, input and output, or what one process leaves for the next.

## When to look again

- The slowest Windows job takes more than 8 minutes in several runs (the slowest measured was 382 s, about 6.4 minutes), or the same half is more than 2 minutes slower than the other on every Node version (the largest measured difference was 117 s): simulate the split again with current file times, then consider a third job.
- There are many more test files: the gain of `isolate: false` grows with their number, because it saves one process start per file.
- The notice about the missing `git.exe` appears in a Windows job: Git for Windows has moved its files, and the step in `ci.yml` needs the new folder.
- GitHub changes the drives, processors or job limits of its runners: measure the temp folder and the number of workers again.
