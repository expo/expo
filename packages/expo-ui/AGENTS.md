# Expo UI

## Native APIs

Keep SwiftUI and Jetpack Compose wrappers thin. Expose configurable behavior to JavaScript and leave state and behavior with the native component. Keep native modifiers as modifiers and imperative methods as methods. For example, expose Compose’s `animateScrollToPage` without adding a controlled prop to synchronize page state.

- Match native component, prop, constant, and enum names on each platform. SwiftUI uses the `scrollDisabled` modifier and Compose’s `HorizontalPager` uses the `userScrollEnabled` prop.
- Use named `export function` declarations for components. Reserve `export const` for non-components and factory results. For a component factory, set `.displayName` to the native name shown in React DevTools, as in [Button](./src/jetpack-compose/Button/index.tsx). Only alias an export when its local name must differ.
- Document every prop with JSDoc. Use `@Field` on iOS and data class fields on Android.
- Use `EventDispatcher` for native events. Follow the `ViewEvent` pattern in [HorizontalPager](./src/jetpack-compose/HorizontalPager/index.tsx) to unwrap values before calling `onCurrentPageChange(position)`. Use `AsyncFunction` for native imperative methods when needed.

## New components

Add a Native Component List example and an API page for each supported platform. For cross-platform components, complete both rows.

| Platform | Register the view                                                          | Export the component                              | Register the example                                                                         | Document the API                                                               |
| -------- | -------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| iOS      | [ExpoUIModule.swift](./ios/ExpoUIModule.swift)                             | [SwiftUI](./src/swift-ui/index.tsx)               | [UIScreen.ios.tsx](../../apps/native-component-list/src/screens/UI/UIScreen.ios.tsx)         | [SwiftUI pages](../../docs/pages/versions/unversioned/sdk/ui/swift-ui/)        |
| Android  | [ExpoUIModule.kt](./android/src/main/java/expo/modules/ui/ExpoUIModule.kt) | [Jetpack Compose](./src/jetpack-compose/index.ts) | [UIScreen.android.tsx](../../apps/native-component-list/src/screens/UI/UIScreen.android.tsx) | [Compose pages](../../docs/pages/versions/unversioned/sdk/ui/jetpack-compose/) |

Put `<ComponentName>Screen.ios.tsx` or `<ComponentName>Screen.android.tsx` beside the registration file. Use the smallest set of examples that covers the features.

## Before committing

- Update the relevant [UI pages](../../docs/pages/versions/unversioned/sdk/ui/) for new features.
- Add new component entry points to [`uiPackagesMapping`](../../tools/src/commands/GenerateDocsAPIData.ts). Run `et gdad -p expo-ui` from the root to regenerate API data. For a cherry-pick, follow the [released SDK workflow](../../docs/README.md#update-the-reference-of-a-released-sdk).
- Run `pnpm lint --max-warnings 0` in this package in addition to the root package checks. Use `@expo/ui` for package checks and changesets.
