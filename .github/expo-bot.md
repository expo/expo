# expo-bot

These commands run on the [expo/expo](https://github.com/expo/expo) repository — Expo’s open-source SDK, apps, and docs. Mention `@expo-bot` on an [issue](https://github.com/expo/expo/issues) or [pull request](https://github.com/expo/expo/pulls) there, or use the slash form. They do nothing on other repos. Only people with write access on expo/expo (OWNER / MEMBER / COLLABORATOR) can trigger them.

Comment `@expo-bot help` on an expo/expo thread for a short list. That command also publishes this file to the [expo-bot profile](https://github.com/expo-bot) when the copy there is behind. A daily cron does the same publish.

## Commands

| Mention | Slash | Where | What it does |
| --- | --- | --- | --- |
| `@expo-bot help` | — | issue or PR | Post a short command list and a link here |
| `@expo-bot verify` | `/verify` | issue or PR | Investigate and post attested findings. On an issue, also opens a fix PR when it can. On a PR, report only unless `--fix`. |
| `@expo-bot verify --fix` | `/verify --fix` | PR (on an issue, fix is already the default) | Also attempt a fix pull request |
| `@expo-bot verify --no-fix` | `/verify --no-fix` | issue or PR | Report only; never open a PR |
| `… --model <name>` or `… with <name>` | `… --fable`, `--opus`, `--sonnet`, `--haiku` | issue or PR | Run the agent on a different model for this run (`fable`/`opus`/`sonnet`/`haiku` or a full `claude-*` id), e.g. `@expo-bot verify with fable`. The flag forms combine with any verify/check/work form; the `with <name>` phrase applies to verify, check, and triage only, since "with" is ordinary prose in a work task. |
| `@expo-bot review` | `/review`, `/expo-review` | PR | One-shot AI review; router picks agents |
| `@expo-bot review all` | `/review all` | PR | Review with every agent |
| `@expo-bot review <agents>` | `/review <agents>` | PR | Review with a named subset (`correctness security`, …) |
| `@expo-bot review autonomous` | `/review autonomous` | PR | Autonomous review of every changed file, for any package. expo-bot approves the PR or requests changes. The commenter needs write access, and the PR must target `main` from a base commit that has the autonomous review prompts. No approval or request for changes when the PR changes a path that a maintainer must review, such as `.github/`, `tools/`, a `package.json`, a lockfile, a submodule or a `REVIEW.md`. `needs_human_review` in `.github/scripts/ai-review-scope.sh` has the full list. No approval when the review skips a changed file, such as a snapshot. |
| `@expo-bot check` | — | PR (on an issue, only the verify half runs) | Verify + review from one comment. `--fix` / `--no-fix` apply to the verify half; the review router picks agents. |
| `@expo-bot dismiss <id>…` | `/dismiss <id>…` | PR | Hide reviewer finding(s); optional `-- reason` |
| `@expo-bot undismiss <id>…` | `/undismiss <id>…` | PR | Restore finding(s) |
| `@expo-bot <task>` | — | open PR **authored by expo-bot** | Carry out that follow-up and push to the same PR |

A bare `@expo-bot` is the same as `@expo-bot help`.

Incidental mentions in the middle of a comment do nothing. The command has to start the comment.

## Notes

- **Review / dismiss / work** are pull-request only.
- **Verify and help** also run on issues. On an issue, `/verify` will open a fix PR when it can; on a pull request it reports only unless you pass `--fix`.
- **Work mode** (`@expo-bot <task>`) only updates PRs expo-bot itself opened. It will not push to a contributor branch.
- Reserved verbs (`help`, `verify`, `check`, `review`, `dismiss`, `undismiss`) are never treated as a work-mode task.

## Review requests

Request a review from expo-bot (**Reviewers** → `expo-bot`) to start the same review as `@expo-bot review autonomous`. Re-request it to review new commits. This needs write access, and the PR must target `main`. It also works on a draft PR.

A request from CODEOWNERS, a request from someone without write access, or a request on a PR into another branch adds the `ai-review` label instead (see [Continuous review](#continuous-review)).

## Continuous review

Label a same-repo PR `ai-review` to run the reviewer on every push. That label cannot start a review on a fork PR (GitHub withholds secrets). Comment `@expo-bot review` instead.
