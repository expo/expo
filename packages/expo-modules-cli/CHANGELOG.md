# expo-modules-cli

## 0.6.1

### Patch Changes

- Add the `expo-modules mockgen` command, which generates the Jest mocks of the native API of an Expo module for jest-expo. `typegen` and `mockgen` leave out the properties and functions with a JS name that starts with `__`, because such a name is private to the package. Both commands also rename a parameter named `arguments` or `eval`, and give a repeated parameter name, such as a second `_`, a positional name, because strict mode code can't bind these names. ([#55848](https://github.com/expo/expo/pull/55848) by [@tsapeta](https://github.com/tsapeta))
- Support `typegen.types` in `expo-module.config.json` to map external, platform convertible, `SharedRef<T>`, or unmodeled native types to inline TypeScript types or type-only imports (`{ from, name?, as? }`). ([#55952](https://github.com/expo/expo/pull/55952) by [@tsapeta](https://github.com/tsapeta))
- `expo-modules typegen` declares the classes of `@ExpoModule(classes:)` as members of the module, like native. The generated type of the `ExpoUI` module now has its `ObservableState` and `WorkletCallback` classes. `typegen` and `mockgen` show a warning for a class in `classes:` that the scan didn't find, for example a class outside the scanned directories, because the module then has no member for it. ([#55894](https://github.com/expo/expo/pull/55894) by [@tsapeta](https://github.com/tsapeta))
- Support configuring the `expo-modules typegen` output path via `typegen.output` in `expo-module.config.json`. ([#55949](https://github.com/expo/expo/pull/55949) by [@tsapeta](https://github.com/tsapeta))
- Emit pure TypeScript types to `src/package.generated.ts` by default from `expo-modules typegen`: stop emitting a default `requireOptionalNative` export and render `Enumerable` enums as literal union types instead of runtime TS `enum`s. If migrating an existing `src/native.types.ts`, rename it to `src/package.generated.ts` before regenerating (to preserve top-level doc comments) or set `typegen.output` / `--out`, call `requireNative<NativePackage>(...)` (iOS-only) or `requireOptionalNative<NativePackage>(...)` in your package's own TypeScript code, and replace enum member references with literal values (per-case enum doc comments are no longer preserved on literal unions). ([#55954](https://github.com/expo/expo/pull/55954) by [@tsapeta](https://github.com/tsapeta))

## 0.6.0

### Minor Changes

- Add the `swift:expand` and `swift:check` commands. `swift:expand` prints the code that the Expo Modules macros generate for Swift sources, without a build. `swift:check` prints only the macro errors and warnings, and exits with code 1 when there is an error. Both need `expo-modules-macros` 0.27.0. ([#52413](https://github.com/expo/expo/pull/52413) by [@tsapeta](https://github.com/tsapeta))
- Add the `--fix` option to `swift:check`. It applies the Fix-Its of the macro diagnostics to the files in place, then checks the files again and prints the diagnostics that are left. ([#53544](https://github.com/expo/expo/pull/53544) by [@tsapeta](https://github.com/tsapeta))
- Rename the `generate-types` command to `typegen`. ([#52927](https://github.com/expo/expo/pull/52927) by [@tsapeta](https://github.com/tsapeta))

### Patch Changes

- `typegen` now renders Swift tuples: an unlabeled tuple as a TypeScript tuple, such as `[number, string]`, and a labeled tuple as an object type, such as `{ x: number; y: number }`. It reads the `scan-exports` schema version 10 of `expo-modules-macros` 0.27.0. ([#52390](https://github.com/expo/expo/pull/52390) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Bind `@JS` functions and properties under a symbol with `@JS(symbol:)`: a well-known symbol such as `@JS(symbol: .iterator)`, or a registered one such as `@JS(symbol: "app.id")` for `Symbol.for("app.id")`. Add `JavaScriptObject.setProperty(_:function:)` and `defineProperty` overloads that take a `JavaScriptSymbol` key. `generate-types` types a `[Symbol.iterator]` or `[Symbol.asyncIterator]` method that returns a JavaScript value as `Iterator<unknown>` or `AsyncIterator<unknown>`. ([#53462](https://github.com/expo/expo/pull/53462) by [@tsapeta](https://github.com/tsapeta))
- Read the `scan-exports` schema of `expo-modules-macros` 0.23.1, which `expo-modules-core` depends on. ([#52200](https://github.com/expo/expo/pull/52200) by [@tsapeta](https://github.com/tsapeta))
- Read the `scan-exports` schema of `expo-modules-macros` 0.31.0, which `expo-modules-core` depends on. An event reports `dispatch` instead of `sync`. ([#52712](https://github.com/expo/expo/pull/52712) by [@tsapeta](https://github.com/tsapeta))
- Read the `scan-exports` schema of `expo-modules-macros` 0.36.0, which `expo-modules-core` depends on. A member bound under a well-known symbol renders as `[Symbol.iterator]`, and one bound under `Symbol.for` is skipped with a warning. ([#53519](https://github.com/expo/expo/pull/53519) by [@tsapeta](https://github.com/tsapeta))
- Support the `scan-exports` schema of `expo-modules-macros` 0.42.0, and generate types for `@JSClass` classes. ([#54184](https://github.com/expo/expo/pull/54184) by [@tsapeta](https://github.com/tsapeta))
- `typegen` now exports the native package from the generated file. The default export is `requireOptionalNative<NativePackage>('<name>')`, with the `name` from the package's `package.json`. ([#54839](https://github.com/expo/expo/pull/54839) by [@tsapeta](https://github.com/tsapeta))
- `typegen` now generates types for `@ExpoView` views and for the package. Each view gets `<Name>Props`, with the props and events of its `@ViewProps` struct, `<Name>Ref`, with the `@JS` functions and properties that JavaScript calls on the ref of the view, and `<Name>`, the type of its component. `NativePackage` is the type of the object that `requireNative` returns for the package, with its public modules, shared object classes, and views. ([#54815](https://github.com/expo/expo/pull/54815) by [@tsapeta](https://github.com/tsapeta))

## 0.3.2

### Patch Changes

- `generate-types` now keeps the doc comments written in the generated file. Each comment stays above the declaration or member with the same TypeScript name. The command warns when it drops a comment because its declaration is gone, and prints the text of that comment. It also warns when a declaration with a comment changed. ([#51782](https://github.com/expo/expo/pull/51782) by [@tsapeta](https://github.com/tsapeta))

## 0.3.1

### Patch Changes

- Parse command-line arguments with `arg`, the parser that `@expo/cli` uses, instead of `commander`. `expo` already installs `arg`, so the CLI no longer adds its own parser to the project. The short flag for `--version` is now `-v`, as in `npx expo`, and the `help` command is replaced by `--help`. ([#51771](https://github.com/expo/expo/pull/51771) by [@tsapeta](https://github.com/tsapeta))

## 0.3.0

### Minor Changes

- Scan with the `expo-modules-macros` version that `expo-modules-core` depends on, found through the `expo` package of the scanned package, instead of a copy of its own. `expo` is now a peer dependency. The CLI reads the `scan-exports` schema of `expo-modules-macros` 0.20.0, and declares enums, records, and unions nested in other types under their own names. ([#51548](https://github.com/expo/expo/pull/51548) by [@tsapeta](https://github.com/tsapeta))

## 0.2.2

### Patch Changes

- [iOS] Update `expo-modules-macros` to 0.16.0, which supports closure arguments in `@JS` functions and initializers. ([#51037](https://github.com/expo/expo/pull/51037) by [@tsapeta](https://github.com/tsapeta))

## 0.2.1

### Patch Changes

- [iOS] Update `expo-modules-macros` to 0.15.0, which generates only the unowned decode for `@Union` and skips cases whose `decodableKinds` can't match. ([#50894](https://github.com/expo/expo/pull/50894) by [@tsapeta](https://github.com/tsapeta))

## 0.2.0

### Minor Changes

- Add the `expo-modules-cli` package with the `generate-types` command, which generates a TypeScript file for the native API an Expo module exports to JavaScript from its Swift sources. ([#50233](https://github.com/expo/expo/pull/50233) by [@tsapeta](https://github.com/tsapeta))
