# Updating Changelogs

Package changelogs are generated from [Changesets](https://github.com/changesets/changesets). Add a changeset instead of editing a package's `CHANGELOG.md`.

Check [when to add a changeset](../../CONTRIBUTING.md#-recording-package-changes) and [which version bump to choose](../../.changeset/README.md#choose-a-version-bump).

Write the summary for package users who have not read the pull request. Put it after the YAML frontmatter.

```md
---
"expo-asset": patch
---

Fix asset URLs when the development server uses a custom origin.
```

Prefix internal work with `[Internal]`. Keep the summary concise. You can use multiple paragraphs and fenced code blocks.

## Reference overrides

The changelog links to the pull request automatically. Use a standalone `See:` line to link to the [original PR for a missing changeset](../../.changeset/README.md#add-a-missing-changeset) or to a migration guide.

```md
Support the new configuration option.

See: [migration guide](https://docs.expo.dev/example)
```

Use an HTTPS URL, an HTTPS Markdown link, or a GitHub reference such as `#123`.

The first valid standalone `See:` line replaces the automatically added pull request or commit
link. The author is still added automatically. Invalid or additional `See:` lines are ignored.
`See:` text in a paragraph or code block is left unchanged.

## Check the changeset

Run `pnpm changeset status` to check the package names and version bumps.
