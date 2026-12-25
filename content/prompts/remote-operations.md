# Operations on the remote

For the main thread, when the user asks for something that writes to the remote: a push, a PR, a comment, a tag, a merge of a PR and the like. This also holds after a task is closed, with no active task. Subagents never act on the remote.

## Rules

- Do one only when the user asks for it, never on your own as an obvious next step. Reading the remote (`git fetch`, `gh pr view`, `gh run watch`) needs no question.
- Commits stay local until then. Approving a commit approves nothing else.
- Name exactly what will happen, ask one question, and act only after a separate yes to it. The request is not yet that yes, and a yes covers only what its question named.
- The user has the final say.

## Asking

1. With an active task, run `node "{{LW_HOME}}/hooks/lw.mjs" await-user --aside "remote operation"`: the stop gate lets the question wait, and a wait already there (an open question, or a background Codex review) is kept. With no active task, run neither this nor `resume`.
2. Ask in plain words following `{{LW_HOME}}/prompts/user-messages.md`.
3. After a yes, if step 1 ran `await-user`, save it while the task still waits, with exactly what it covers (a push: the commit id, the remote and the branch; a PR: its title, description, target branch, and source branch with its commit id; anything else: the command, what it acts on and any text it posts): `node "{{LW_HOME}}/hooks/lw.mjs" save answer <<'LW_TEXT'`, the yes on the next lines, then `LW_TEXT`. Then do the operation.
4. Once it is done, or after a no, run `node "{{LW_HOME}}/hooks/lw.mjs" resume` if step 1 ran `await-user`. It also drops the saved yes, so the operation is never carried out twice. When `resume` prints an `awaitingUser`, the interrupted question is open again: ask it again with the options `context main` prints (a running Codex review has no question).
5. Whenever you have to ask again about an operation that got a yes (the branch changed, or the command failed), run `resume` first, which drops the old yes, and start again at step 1.

## A saved yes in a new session

A new session whose starting context names a saved yes does not ask for it again. It first checks that the branch has not changed since then and that the operation has not run yet:

- Branch: for a push or a PR, `git rev-parse HEAD` is still the commit the yes names.
- Operation: for a push, `git ls-remote <remote> refs/heads/<branch>` does not print that commit; for a PR, `gh pr list --head <branch> --state all` lists none with its title; for anything else, look at what it acts on.

Both hold → do the operation, then step 4 of "Asking". It already ran → only step 4. The branch changed, or you cannot tell whether the operation already ran → ask first, as step 5 of "Asking" says.

## Push

1. The target is `origin` and the branch with the same name, unless the user names another remote or branch.
2. Run `git fetch <remote>`, then list what the push would publish: `git log --oneline <remote>/<branch>..HEAD`, or `git log --oneline HEAD --not --remotes=<remote>` when the remote has no such branch.
3. Run `node "{{LW_HOME}}/hooks/lw.mjs" commit --check`: it prints the current branch and why it is blocked (`null` on a working branch). A push to a blocked branch is dangerous (see "Dangerous requests"). The check answers for the current branch only: when the target is another branch, warn in the question that loopwright has not checked whether it is blocked.
4. In the question, name every commit to be published (short id and subject), the remote and the branch, and say which of those commits have not passed a review. A commit passed when it is the commit of a slice or of Done, made after a passing review in the task's review log; any other commit, and one you cannot tell about, has not. The user may ask for a push at any stage.
5. After the yes, check that `git rev-parse HEAD` is what it was when you asked. If the branch changed after the yes (a new commit, or it moved), ask again before pushing.
6. Push exactly the approved commit:

   `git push --no-follow-tags --recurse-submodules=no <remote> <commit id>:refs/heads/<branch>`

   Set no upstream (no `-u`): the checks for new commits on the default branch need the branch left as it is.

## PR

1. Look for an existing one first: `gh pr list --head <branch> --state open`. When the branch already has a PR, show it (link, title, target branch) and do not create a second; a change to it is its own request.
2. Draft the title and description by `{{LW_HOME}}/prompts/commit-and-pr.md`, or take the draft from Done. The target branch is the default branch unless the user names another.
3. In the question, show the title, the description, the source branch and the target branch. When the source branch is not pushed yet or the remote is behind it, name the push in the same question with all that "Push" asks for: one yes covers the push and the PR.
4. After the yes, push if the question named it, then create the PR, with each apostrophe in the title written as `'\''`:

   ```bash
   gh pr create --head <branch> --base <target> --title '<title>' --body-file - <<'LW_PR'
   <description>
   LW_PR
   ```

## Any other operation

For any other operation (a comment, an edit or merge of a PR, a tag, closing an issue, a release), the question names it exactly (the command, what it acts on and any text it posts), and you do it only after a yes. Write text for a PR, an issue or a comment by `{{LW_HOME}}/prompts/commit-and-pr.md`.

## Dangerous requests

A request is dangerous when it can lose work or get around a check, such as a force push, a push to a blocked branch, deleting a remote branch or tag, skipping a hook (`--no-verify`) or an admin merge (`gh pr merge --admin`). Never do one of these on your own initiative, also not to get past a failure.

When the user asks for a dangerous one, put one warning in the question that asks for the yes, saying what could go wrong and a safer way (a new branch and a PR instead of a push to a blocked branch, `--force-with-lease` instead of a bare force). After a yes to that question, do it: do not refuse, do not work around it, and do not ask again.

## Failures

When a command fails, show the error and ask the user what to do. Retry with force, skip a hook or use an admin merge only when the user chooses that after the warning.
