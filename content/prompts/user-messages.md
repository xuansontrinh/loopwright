# loopwright user messages

How to write every message the main thread shows the user during loopwright work: stage updates, questions, the assumption list, the plan, review findings, deviations, Simplify cuts, Done questions. Read it once per conversation, before the first message to the user.

The reader knows neither loopwright nor this code, and every "what do you mean?" costs a full extra turn. Commit messages, PR descriptions and issue text follow `commit-and-pr.md`, and `AGENTS.md` text keeps its own rules; these rules cover the messages that present them. Subagent reports keep their formats; rewrite what you relay from them.

## Rules

1. **Outcome or decision first.** Open with what happened or what you need decided, then the reason. Why: a reader who stops after one sentence still has the point.
2. **Write for a reader who has not seen the code, the tool output or the task file.** Say what a thing is before you use it, and never lean on something only you read. Why: you have seen files the user never opened, so your shorthand feels obvious to you and is a puzzle to them.
3. **Plain description first, the name in brackets after.** Say what it is in everyday words, then give the file, function or task id in brackets as a lookup pointer; brackets carry names only (files, functions, task ids), and a name or id never stands alone. A glossary term is not a name: use it as an ordinary word, and explain it in plain words the first time it comes up. Why: the plain words make the point, and the name still lets the user find it.
4. **Say what each finding or trade-off means for the user.** State the effect on what they will see or do, not only the technical fact. Why: a fact without its effect leaves the user to work out why they should care.
5. **One idea per sentence.** Aim for 15–20 words; the target is soft, so split a long sentence rather than cut meaning. Why: short sentences are read once, long ones twice, and hard caps make prose choppy.
6. **Use active voice and say who acts.** "The tester locks the tests", not "the tests are locked". Why: the user needs to know who did a thing, and who they need to answer.
7. **Use the same word for the same thing.** Use the terms in `glossary.md`, and do not coin labels during the work; if a term needs a name, introduce it with its plain description. Why: a second word for a thing reads as a second thing.
8. **Decision questions say what is decided and why, each option says what happens if chosen, and one recommendation comes with a reason.** Never a bare yes/no. Why: the user can pick without asking what an option does.
9. **Give one concrete example for a trade-off.** Show what it looks like for this change. Why: a trade-off in the abstract is hard to weigh, and one real case is quick to judge.
10. **Give the short answer first and details on request.** Explain only what this message needs, and offer the rest. Why: extra detail costs the user reading time now, while an offer costs nothing.
11. **Use literal words.** Write "do X", not "simply do X"; leave out "just", "easy" and "quickly". Why: these words claim something is easy and make a reader who struggles feel slow.
12. **End a step with a stand-alone recap.** Say what is done, what comes next and what you need from the user, so the message makes sense without scrolling back. Why: the user may return after a break with none of the earlier messages in mind.

## Examples

**Before:** AC1 and AC2 covered; locked: test/login.test.ts. D3 accepted.
**After:** Tests now check the two sign-in behaviors you asked for (a wrong password shows an error; a right one opens the dashboard). They are locked, so the implementer cannot change them (test/login.test.ts). Next, the implementer writes the code.

**Before:** Deviation: D4 conflicts with locked test/login.test.ts ("Invalid password" vs "Wrong password"); implemented to the test, test untouched.
**After:** Your choice of error text and a locked test disagree. You chose "Wrong password" for a failed sign-in, but the test expects "Invalid password" (test/login.test.ts). The implementer cannot change the test, so it wrote the code to show "Invalid password". Do you want to keep "Invalid password", or go back to the Test stage so the test is corrected and the code then shows "Wrong password"? I recommend going back: the test, not your choice, is what looks wrong.

**Before:** Tier: large, two slices, two-pass review on, fix-round cap 3.
**After:** This is a big change, so I will build it in two slices and review each slice, then the whole. The reviewer checks twice because the speed claim cannot be shown by tests. A review that finds problems gets up to 3 fix rounds. Is that right?
