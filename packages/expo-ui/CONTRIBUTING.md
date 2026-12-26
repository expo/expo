# Contributing to `@expo/ui`

`@expo/ui` maps native UI frameworks (SwiftUI on iOS, Jetpack Compose on Android) to React Native.

## Before opening a PR

- [ ] Run [package checks](../../CONTRIBUTING.md#common-package-scripts) for `@expo/ui` and `pnpm lint --max-warnings 0` in this package. Use `@expo/ui` for [changesets](../../CONTRIBUTING.md#-recording-package-changes).
- [ ] After you change the Swift API of a module, a shared object, or a view, run `pnpm typegen` and then `pnpm mockgen` in this package on macOS. Commit `src/package.generated.ts` and `mocks/native.generated.ts`. In Jest on iOS, the package has only the views of the generated mocks, so an app test that renders a view that is missing there throws an error.
- [ ] Update the relevant [UI pages](../../docs/pages/versions/unversioned/sdk/ui/) for new features. Include an example for each new or updated component.
- [ ] For new or updated components and modifiers, add examples in Native Component List ([native](../../apps/native-component-list/src/screens/UI/) or [universal](../../apps/native-component-list/src/screens/UIUniversal/)).
- [ ] Add new component entry points to [`uiPackagesMapping`](../../tools/src/commands/GenerateDocsAPIData.ts).
- [ ] For public type or TSDoc changes, [regenerate and commit API data](../../docs/README.md#which-data-to-update-and-when). For cherry-picks, follow the [released SDK workflow](../../docs/README.md#update-the-reference-of-a-released-sdk).

From the repository root, run `et gdad -p <key>` for each affected page.

| Page                      | Example key                         |
| ------------------------- | ----------------------------------- |
| SwiftUI component         | `expo-ui/swift-ui/button`           |
| Jetpack Compose component | `expo-ui/jetpack-compose/button`    |
| Universal component       | `expo-ui/universal/button`          |
| Community wrapper         | `expo-ui/community/bottom-sheet`    |
| SwiftUI modifiers         | `expo-ui/swift-ui/modifiers`        |
| Jetpack Compose modifiers | `expo-ui/jetpack-compose/modifiers` |

Use `et gdad -p expo-ui` only for shared changes that affect the whole package.

## Project structure

- `packages/expo-ui/ios/` - Swift/SwiftUI source files
- `packages/expo-ui/android/` - Kotlin/Jetpack Compose source files
- `packages/expo-ui/src/swift-ui/` - TypeScript components and types for the SwiftUI side
- `packages/expo-ui/src/jetpack-compose/` - TypeScript components and types for the Compose side

## General guidelines

- **Match the native APIs** — prop names, types, and behavior should mirror their SwiftUI / Jetpack Compose counterparts as closely as possible.
- **Reuse existing types** — before creating a new Record or TypeScript type, check if one already exists.
