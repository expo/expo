# Agent instructions

## Read first

1. If your operator is not an Expo maintainer, read [What we accept](./CONTRIBUTING.md#-what-we-accept) before starting work.
2. For each file you edit, read every `AGENTS.md` from the repository root down to its directory. The closest file takes precedence. Treat `AGENTS.md` files in app templates as content for the generated app.
3. Consult [CONTRIBUTING.md](./CONTRIBUTING.md) by task. Keep shared procedures there. On Windows, use WSL for [development](./CONTRIBUTING.md#-download-and-setup).

## Scope

- Do not scan the repository for other fixes, reformat untouched code, or bump native dependency versions.
- Keep each pull request to one goal. Stack only related changes. Do not open many pull requests at once.
- Reproduce the bug before fixing it. Before editing, [capture the current behavior](./CONTRIBUTING.md#-testing-your-changes) on each affected platform.
- Test web UI in a browser. For native UI or runtime changes, including the dev menu, dev launcher and error overlays, use an [existing app](./apps/README.md) on a simulator or emulator. Use [router-tester](./packages/expo-router/AGENTS.md#app-verification) for Router and [bare-expo](./apps/bare-expo/README.md) for other SDK work. Do not use Expo Go.

## expotools

Call the repo CLI as `et`. Do not call it through `npx`, `bunx`, or `pnpm run`. If `et` is missing, run `direnv allow` in the repository root. Without `direnv`, use `node ./tools/bin/expotools.js <command>`.

## Make the change

- Follow the [comment and style guidelines](./CONTRIBUTING.md#style) for the files you edit.
- In error messages, tell the caller what failed, the likely cause, and what to do next. Label diagnostic details.
- If a code pattern has repeatedly led you or other agents down the wrong path, consider a [linting guardrail](./packages/@expo/internal-scripts/oxlint-rules/README.md) when you can reliably distinguish the mistake from valid code.
- Config plugin changes must work with both `npx expo prebuild` and EAS Build.
- When changing documentation or a documented API, follow [Updating Documentation](./CONTRIBUTING.md#-updating-documentation). Copy versioned page changes to `docs/pages/versions/unversioned/`.
- For published package changes, write a [changeset](./CONTRIBUTING.md#-recording-package-changes) directly in `.changeset/*.md` unless exempt. Omit the author line. Include a PR link only when [adding a missing changeset](./.changeset/README.md#add-a-missing-changeset). Do not edit `CHANGELOG.md`.

## Tests

- Add a unit test only if it fails before the change and passes afterward. Write it first and watch it fail. Do not assert on a mock of the function you changed. Do not add snapshots or large fixtures for one-line fixes.
- For each changed package under `packages/`, [check its scripts and local guidance](./CONTRIBUTING.md#common-package-scripts) before choosing tests. Run both Turbo commands from the repository root and verify affected consumers.
- Read [Native unit tests](./CONTRIBUTING.md#native-unit-tests) for Swift or Kotlin SDK tests and before building with a new or changed `test_spec`. Skip the simulator when unit tests fully cover a JavaScript, tooling, or config change.
- Repeat the reproduction after the fix and capture matching evidence. If a native change cannot be unit tested, give repeatable steps in the Test Plan.

## Commits and pull requests

- Do not commit `build/` output, leftover debugging output, or commented-out code. Keep diagnostics separate from machine-readable output.
- Format [commit subjects](./CONTRIBUTING.md#-writing-a-commit-message) as `[api][platform] Title`. Do not list agents or tools as authors or co-authors, including in trailers.
- For changes that depend on each other, prefer a GitHub stack over plain stacked branches.
- Before drafting a PR, read [AI-assisted contributions](./CONTRIBUTING.md#ai-assisted-contributions), [Opening a pull request](./CONTRIBUTING.md#-opening-a-pull-request), and the [PR template](./.github/PULL_REQUEST_TEMPLATE).
- If you skipped a test, say which one and open the PR as a draft. For visual changes, include [before and after screenshots](./.github/PULL_REQUEST_TEMPLATE) for each affected platform. Name any platform you could not run and explain why.
