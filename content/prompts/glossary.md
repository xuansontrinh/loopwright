# loopwright glossary

Use one term for each idea, in every skill, agent file, prompt, doc and message to the user. A second word for the same thing reads as a second thing. Each entry gives the term, a one-line definition, and the phrases not to use for it; a test fails when a `Not:` phrase appears in the shipped files or docs. A new term goes into both copies of this file (`GLOSSARY.md` and `content/prompts/glossary.md`).

- **task id** (AC3, D2, A1, S2, W1, R1, U1): a short label in the task file for one acceptance criterion, decision, assumption, slice, work item, review round or undecided finding; say what the item is, never the label alone.
- **acceptance criterion** (AC): one thing the finished work must do that you can see, such as "an expired link shows a clear message".
- **acceptance test**: an automated test, written before the code, that checks one acceptance criterion; when it passes, that behavior works.
- **blocked check**: a check command that the sandbox stops from giving a real result, so it has neither passed nor failed until it runs on the host (outside the sandbox).
- **locked test**: a test file fixed with a fingerprint so the implementer cannot change it to make it pass.
  Not: frozen, frozen test, frozen tests
- **re-lock**: locking a test file again after it was edited, which is allowed only after you chose to go back, approved a pull or approved an edit of that test.
- **tier**: how big the task is (small, standard or large); it sets how much process the task gets.
- **profile**: how much effort the helper agents spend (lean, balanced, thorough or deep); more effort costs more time and tokens.
- **slice**: one separately built and checked piece of a large task.
- **work item** (W): one line of the task's ordered work plan, saying what changes and in which files; the implementer marks it done when it finishes it.
  Not: delivery step
- **origin label**: the words in brackets near the start of an entry in the task file, such as [from Reviewer, after S2 R5], that say whose idea the entry was and after which review round (here slice 2, round 5) or in which stage it was added; the state tool writes it.
- **replaced entry**: a work item, decision or criterion that a newer one took over from; it is kept with a red cross (❌), its text struck through and the id of the newer one (a decision in the task folder), and it no longer applies.
- **main file**: the task file itself, which shows what is being worked on now, as opposed to the files in the task folder.
- **task folder**: the folder next to the main file with the same name; it holds the details of decisions and everything about finished work, and the state tool reads it together with the main file.
- **stop gate**: a check that keeps the agent from ending its turn while a build or review is unfinished.
- **fix round**: one pass of fixing what a review found, followed by another review; each task has a limit, which starts fresh after the task goes back to Plan with a scope change.
  Not: repair round, repair rounds, repair attempt, repair attempts
- **review round**: one run of the reviewer over the change, counted from 1 per scope in the review log, and not restarted after a scope change.
- **two-pass review**: the reviewer checks the change twice, once without hints and once against the implementer's own report of what it did.
- **undecided finding**: a review concern the reviewer cannot settle alone, so you decide whether to fix it or dismiss it.
  Not: open finding, open findings
- **minor finding**: a review concern that does not start a fix round, such as an unlikely case, cleanup or a weak test; you see them all once, as a list, and pick which to fix.
- **minor fixes**: the fixing and reviewing of the minor findings you picked after the last review passed; the progress list shows it on a line of its own. Findings picked together with included siblings are ordinary work of the new plan instead.
- **deviation**: something the implementer did differently from the plan or could not do as planned; you accept it, ask for a fix, or go back.
- **worktree**: a separate working folder of the same repository, on its own branch, so two tasks do not mix.
- **base commit**: the saved point in git history where the task began; the review compares the work against it.
- **implementer**: the agent that writes the code in Build; the tester writes the tests.
  Not: code writer
- **stage**: one of Plan, Test, Build, Review and Done; "step" is kept for the numbered steps inside a stage.
  Not: Plan step, Test step, Review step, Done step, Build step
- **context restore**: what runs after compaction to print the session's starting context again.
  Not: context reinjection
- **starting context**: what a role needs from its task, printed by the state tool (`lw.mjs context`) instead of the whole task file.
- **handoff note**: a short saved note, replaced each time, with what cannot be found elsewhere: work in progress, failed attempts, environment quirks.
- **saved answer**: your answer to a question, kept on disk until the task has acted on it, so a session that ends in between does not lose it.
- **fresh session**: a new conversation that picks the task up from disk, so the old conversation is not re-read.
  Not: fresh context, fresh-context
- **go back**: return to an earlier stage after Build began, by `reopen`, only on your choice.
- **state tool**: the script (`lw.mjs`) that records the stage, history and locked tests and edits the task file; name the file only in brackets or in commands.
- **stub**: a short task file saved for later by Park, with a goal and nothing decided.
  Not: proposed task, proposed tasks
- **park**: save a stub for later instead of working on it now.
- **follow-up**: a change found while working that belongs in its own later task, not in this one.
- **override**: doing what a loopwright rule refuses because you insist on it, after one warning and your yes; it covers that one case only.
