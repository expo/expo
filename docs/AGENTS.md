# Expo documentation

Run these checks from `docs/` with Node.js 24 or newer before pushing a docs change.

```sh
pnpm test
pnpm ja:check
pnpm test:worker
NODE_ENV=production pnpm lint --max-warnings 0
pnpm lint-prose
```

The [docs workflow](../.github/workflows/docs-pr.yml) uses Vale to check prose in changed lines. The local prose check scans the full configured paths, so it can also report unrelated findings. PRs labeled `preview` also run `pnpm export`.

## Writing and navigation

- Register new pages in [navigation.js](./constants/navigation.js) so they appear in the sidebar.
- Use sentence case for headings. If Vale flags a new product name, add it alphabetically to the exceptions in [HeadingCase.yml](./.vale/writing-styles/expo-docs/HeadingCase.yml).
- Review snapshot differences before updating snapshots with `pnpm test -u`.
