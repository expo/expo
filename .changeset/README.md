# Changesets

Check [which changes need a changeset](../CONTRIBUTING.md#-recording-package-changes). Mixing private and published packages in a changeset causes `changeset version` to fail.

## Choose a version bump

If one change affects multiple packages, prefer one changeset. In `pnpm changeset`, choose a bump for each affected public package.

- `patch` for fixes and backwards-compatible maintenance
- `minor` for backwards-compatible features
- `major` for breaking changes. Do not use `major` on an `sdk-*` release branch.

Prefix the summary with `[Internal]` for internal changes. See [Updating Changelogs](../guides/contributing/Updating%20Changelogs.md) for summary examples and [reference overrides](../guides/contributing/Updating%20Changelogs.md#reference-overrides).

## Add a missing changeset

If a PR merged without a changeset, add one in a follow-up PR. Use a standalone `See:` line so the changelog links to the original PR instead of the follow-up.

```md
Fix asset URLs when the development server uses a custom origin.

See: [#123](https://github.com/expo/expo/pull/123)
```

## Release policy

For pull requests targeting `main`, code review checks the release policy in [`expo.json`](./expo.json):

- When `branches.main.allowMajor` is `false`, major bumps are not currently allowed and produce an error.
- When `branches.main.publish` is set, major and minor bumps produce warnings because these releases may not be accepted during a beta period. Use `patch` instead of `minor` during this period.
