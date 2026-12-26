# Changesets

Check [which changes need a changeset](../CONTRIBUTING.md#-recording-package-changes). Mixing private and published packages in a changeset causes `changeset version` to fail.

## Choose a version bump

If one change affects multiple packages, prefer one changeset. In `pnpm changeset`, choose a bump for each affected public package.

- `patch` for fixes and backwards-compatible maintenance
- `minor` for backwards-compatible features
- `major` for breaking changes. Do not use `major` on an `sdk-*` release branch.

## Write the summary

After the YAML frontmatter, briefly describe the change for package users who haven't read the PR. Prefix internal changes with `[Internal]`. You can use multiple paragraphs and fenced code blocks.

```md
---
"expo-asset": patch
---

Fix asset URLs when the development server uses a custom origin.
```

Run `pnpm changeset status` to check package names and version bumps.

## Reference overrides

The first valid standalone `See:` line replaces the generated PR or commit link. The generator still adds the author. Use an HTTPS URL, an HTTPS Markdown link, or a GitHub reference such as `#123`.

```md
See: [migration guide](https://docs.expo.dev/example)
```

The generator ignores invalid or additional directives and leaves `See:` in paragraphs and code blocks unchanged.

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
