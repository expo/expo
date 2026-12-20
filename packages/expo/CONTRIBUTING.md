# Contributing to `expo`

Follow the [repository setup](../../CONTRIBUTING.md#set-up-for-development) and [package checks](../../CONTRIBUTING.md#common-package-scripts).

## Unit tests

[`pnpm test`](./package.json) runs the SDK Jest suite, then the [SwiftPM plugin tests](./scripts/spm/jest.config.js), then template checks. A failure skips the remaining steps. Run them separately with `pnpm test:spm-plugin` or `pnpm test:templates`.

## Testing in an app

Run `pnpm build` before trying the local package in [bare-expo](../../apps/bare-expo/README.md). Use Native Component List for demos.

Use [native unit tests](../../CONTRIBUTING.md#native-unit-tests) for isolated Swift or Kotlin logic. When native SDK behavior needs integration coverage, [update Test Suite](../../apps/test-suite/README.md#adding-tests). Use a physical device for APIs unavailable on a simulator.
