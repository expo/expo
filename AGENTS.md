# Agent instructions

## Read first

1. If your operator is not an Expo maintainer, read [What we accept](./CONTRIBUTING.md#-what-we-accept) before starting work.
2. For each file you edit, read every `AGENTS.md` from the repository root down to its directory. The closest file takes precedence. Treat `AGENTS.md` files in app templates as content for the generated app.
3. Consult [CONTRIBUTING.md](./CONTRIBUTING.md) by task. Keep shared procedures there. On Windows, use WSL for [development](./CONTRIBUTING.md#-download-and-setup).

## Scope

- Do not scan the repository for other fixes, reformat untouched code, or bump native dependency versions.
- Keep each pull request to one goal. Stack only related changes. Do not open many pull requests at once.
- Reproduce the bug before fixing it. For visible changes, take a screenshot on each affected platform before editing.
- For UI, native runtime, dev menu, dev launcher, or error overlay changes, use an [existing app](./apps/README.md) on a simulator or emulator. Use [router-tester](./packages/expo-router/AGENTS.md#app-verification) for Router and [bare-expo](./apps/bare-expo/README.md) for other SDK work. Do not use Expo Go.

## expotools

Call the repo CLI as `et`. Do not call it through `npx`, `bunx`, or `pnpm run`. If `et` is missing, run `direnv allow` in the repository root. Without `direnv`, use `node ./tools/bin/expotools.js <command>`.

## Make the change

- Follow the [style guides](./CONTRIBUTING.md#style). Comment only on constraints the code cannot show. Put bug history in the PR's `Why` section.
- In error messages, tell the caller what failed, the likely cause, and what to do next. Label diagnostic details.
- If a code pattern has repeatedly led you or other agents down the wrong path, consider a [linting guardrail](./packages/@expo/internal-scripts/oxlint-rules/README.md) when you can reliably distinguish the mistake from valid code.
- Config plugin changes must work with both `npx expo prebuild` and EAS Build.
- Follow the [documentation style guide](./guides/Expo%20Documentation%20Writing%20Style%20Guide.md). Copy [versioned docs changes](./CONTRIBUTING.md#-updating-documentation) to `docs/pages/versions/unversioned/`.
- For published package changes, write a [changeset](./CONTRIBUTING.md#-recording-package-changes) directly in `.changeset/*.md` unless exempt. Omit the author line. Include a PR link only when [adding a missing changeset](./.changeset/README.md#add-a-missing-changeset). Do not edit `CHANGELOG.md`.

## Tests

- Add a unit test only if it fails before the change and passes afterward. Write it first and watch it fail. Do not assert on a mock of the function you changed. Do not add snapshots or large fixtures for one-line fixes.
- See [Testing Your Changes](./CONTRIBUTING.md#-testing-your-changes) for Jest and E2E tests. For Swift or Kotlin, follow [Native unit tests](./CONTRIBUTING.md#native-unit-tests). Refresh pods after adding or changing an iOS `test_spec`.
- Run `et check-packages <package>` for each changed package. See [package scripts](./CONTRIBUTING.md#common-package-scripts) for individual tasks. Skip the simulator when unit tests fully cover a JavaScript, tooling, or config change.
- Repeat the reproduction after the fix. If a native change cannot be unit tested, give repeatable steps in the Test Plan. For visible changes, capture matching screenshots.

## Commits and pull requests

- Do not commit `build/` output, debug logs, `console.log`, or commented-out code.
- Format [commit subjects](./CONTRIBUTING.md#-writing-a-commit-message) as `[api][platform] Title`. Do not list agents or tools as authors or co-authors, including in trailers.
- Before drafting a PR, read [AI-assisted contributions](./CONTRIBUTING.md#ai-assisted-contributions), [Opening a pull request](./CONTRIBUTING.md#-opening-a-pull-request), and the [PR template](./.github/PULL_REQUEST_TEMPLATE).
- If you skipped a test, say which one and open the PR as a draft. For visible changes, include [before and after screenshots](./.github/PULL_REQUEST_TEMPLATE) for each affected platform. Name any platform you could not run and explain why.
