# Blocked branch

`lw.mjs commit --prepare` or `commit` refused because the current branch is not a working branch. The message names the branch, the reason and a suggested branch name. Commit there only when the user chooses to commit there anyway, and never get around the refusal another way.

1. Run `node "{{LW_HOME}}/hooks/lw.mjs" await-user "new branch"`.
2. Tell the user in plain words following `{{LW_HOME}}/prompts/user-messages.md` why the branch is refused (the reason from the message), and ask one question: create a working branch here and commit there (offer the suggested name; the user may change it), commit on this branch anyway, or skip the commit. Put one warning in that question, with the reason and what could go wrong (the commit lands on a branch others build on without its own review, a later push of it may be rejected, and on a detached HEAD it is easily lost); a new branch is the safer way. That warning is enough: do not ask again.
3. While the task still waits, save the answer, with the branch name the user chose, with `node "{{LW_HOME}}/hooks/lw.mjs" save answer <<'LW_TEXT'`, the answer on the next lines, then `LW_TEXT`; then run `node "{{LW_HOME}}/hooks/lw.mjs" resume`. Below, the commit step starts again at its `await-user`.
   - New branch → run `node "{{LW_HOME}}/hooks/lw.mjs" branch <name>`. It switches in place and keeps the changes. A name that is taken fails with its own message: show it and ask for another name, or skip. Then go on with the commit step.
   - Commit there anyway → go on with the commit step, adding `--on-blocked-branch` to both `commit --prepare` and `commit`. Use the flag only after the user chose this, and only for this commit.
   - Skip → nothing is committed and the changes stay in the working tree. The task goes on: the slice is still marked passed and Done still closes.
