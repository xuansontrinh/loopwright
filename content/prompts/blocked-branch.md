# Blocked branch

`lw.mjs commit --prepare` or `commit` refused because the current branch is not a working branch. The message names the branch, the reason and a suggested branch name. Never commit on that branch, and never try to get around the refusal.

1. Run `node "{{LW_HOME}}/hooks/lw.mjs" await-user "new branch"`.
2. Tell the user in plain words following `{{LW_HOME}}/prompts/user-messages.md` why the branch is refused (the reason from the message), and ask one question: create a working branch here and commit there (offer the suggested name; the user may change it), or skip the commit.
3. After the answer run `node "{{LW_HOME}}/hooks/lw.mjs" resume`.
   - New branch → run `node "{{LW_HOME}}/hooks/lw.mjs" branch <name>`. It switches in place and keeps the changes. A name that is taken fails with its own message: show it and ask for another name, or skip. Then go on with the commit step from `commit --prepare`.
   - Skip → nothing is committed and the changes stay in the working tree. The task goes on: the slice is still marked passed and Done still closes.
