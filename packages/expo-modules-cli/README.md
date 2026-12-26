<p>
  <a href="https://docs.expo.dev/modules/">
    <img
      src="../../.github/resources/expo-modules-cli.svg"
      alt="expo-modules-cli"
      height="64" />
  </a>
</p>

Command-line tools for developing Expo modules, available as `expo-modules`.

## Commands

A command with a language prefix, such as `swift:`, uses the tools of that language and reads only its sources. A command without a prefix gives a result that doesn't depend on the native language.

### `expo-modules typegen [packageDir]`

Generates TypeScript types for the native API an Expo module exports to JavaScript. It scans the package's Swift sources for `@ExpoModule`, `@SharedObject`, `@Record`, and `@Union` types annotated with the Expo Modules macros, for `@ExpoView` views, and for `Enumerable` enums, and writes them to one TypeScript file per package, `src/package.generated.ts` by default, containing only type declarations with no runtime code. Modules extend `NativeModule` and shared objects extend `SharedObject`, both imported from `expo`. Like the module object in the main runtime, a module has the classes of `@ExpoModule(classes:)` as members, with the types of the classes (`typeof Statement`). The `@Event` declarations of a class become an exported `<Name>Events` type passed to its base class, the same shape hand-written modules use. A shared object without a `@JS init` gets a private constructor, since only native code creates its instances. The types leave out the properties and functions with a JS name that starts with `__`, because such a name is private to the package. `Enumerable` enums become literal union types of their raw values, and `@Union` types the union of their member types. A type nested in another type is declared under its own name, without the names of the types around it (`Encoding` for `DigestOptions.Encoding`). The command leaves the file untouched when it already holds the generated content, only replaces a file that starts with its own header, so it never overwrites a hand-written file, and removes such a file when the package no longer exports anything.

```sh
expo-modules typegen packages/expo-video
```

Each `@ExpoView` view gets three types, named with the JS name of the view. `<Name>` is `React.ComponentType<<Name>Props>`, the type of the component that JavaScript reads from the package. `<Name>Props` extends `ViewProps` from `react-native` with the props and the events of the view's `@ViewProps` struct, and a `ref` prop. Every prop is optional, because native code resets a prop that React leaves out to its default value. An event handler gets a `NativeSyntheticEvent` with the payload in `nativeEvent`. `<Name>Ref` is the type of the ref: the `HostInstance` from `react-native` with the `@JS` properties and functions of the view. A function that runs on the main thread or is `async` returns a promise. A `nonisolated` or `@JavaScriptActor` function that isn't `async` returns its result directly. When the scan doesn't find the `@ViewProps` struct of a view, the props type accepts any prop and the command prints a warning.

The file also declares `NativePackage`, the type of the object that `requireNative` returns for the package on iOS. It has the modules, the top-level shared object classes, and the views of the package that are `public` or `open`, under their JS names, because autolinking registers only those. A module has the type of its instance, a shared object class is `typeof` its class, and a view has the type of its component. The generated file emits only TypeScript types and does not call `requireNative` itself, so importing its types adds no runtime side effects on any platform and compiles cleanly with `tsc`. Because `requireNative` is iOS-only and throws on Android and web, call `requireNative<NativePackage>('expo-blur')` in an iOS-specific file (such as `src/package.ios.ts`) alongside Android and web implementations, or use `requireOptionalNative<NativePackage>('expo-blur')`, which returns `null` when the native package is not available. Local modules (in the app's `nativeModulesDir`, `modules` by default) register under `$local`, so pass `'$local'` instead of the package name (for example, `requireNative<NativePackage>('$local')`).

Write the doc comments of the API in the generated file. On each run, the command reads the block comments (`/** ... */`) above each declaration and member, and writes each one back above the declaration or member with the same TypeScript name. For `Enumerable` literal union types, doc comments are kept on the type declaration itself rather than on individual literal values. A comment stays with its declaration when the declaration moves. An overload keeps its comment while its signature stays the same. The other overloads of a function match in order. New declarations get no comment. A file whose only changes are doc comments is still up to date for `--check` when each comment is directly above its declaration, at the same indentation. The command writes each comment in that place, so a file with comments placed differently, or one that a formatter changed, is out of date until the next run.

The command prints a warning in three cases:

- A declaration with a comment is no longer generated, for example because it was removed or renamed. The command drops the comment and prints its text below the warning. If the declaration was renamed, add the comment to the new name.
- A comment is not above any declaration or member, for example because it is inside a parameter list, at the end of a body, or after code on the same line. The command drops the comment and prints its text below the warning.
- A member or one-line declaration with a comment changed. The command keeps the comment and warns on that run only, so check that the comment still describes the declaration.

The command runs on macOS, Linux, and Windows, on x64 and arm64. On Linux, the scanner needs glibc 2.34 or later, so it doesn't run on Alpine Linux. The scanners for Linux and Windows are optional dependencies of `expo-modules-macros`, so install the JavaScript dependencies without skipping the optional ones.

The command scans with the `expo-modules-macros` version that the package's `expo-modules-core` depends on, the same version the iOS build compiles the macros with. It finds that version through the `expo` package, so `expo` must be installed in the package, which every Expo module has as a peer dependency.

Options:

- `-o, --out <path>`: the TypeScript file to write, relative to the package directory. Overrides `typegen.output` in `expo-module.config.json`. Defaults to `src/package.generated.ts`.
- `--scanner <path>`: path to the Expo Modules scanner executable. Defaults to the scanner that ships with the `expo-modules-macros` version that `expo-modules-core` depends on.
- `--check`: verify that the file is up to date without writing it. Exits with code 1 when the file is missing, outdated, or no longer needed, so a CI job can catch a stale committed file.

To configure `typegen` for the package, add a `typegen` section to `expo-module.config.json`:

```json
{
  "typegen": {
    "output": "src/custom/package.generated.ts",
    "types": {
      "CGPoint": "{ x: number; y: number }",
      "ImageRef": { "from": "expo-image" },
      "SharedRef<UIImage>": { "from": "expo-image", "name": "ImageRef" },
      "ExternalOptions": { "from": "other-pkg", "name": "Options", "as": "ExternalOptions" }
    }
  }
}
```

`typegen.types` maps native types that the scanner doesn't find in this package (such as platform convertibles, `SharedRef<T>` types, or types from another package) to inline TypeScript types or type-only imports (`from`, optional `name` defaulting to the unqualified native name, and optional `as` alias when the imported name conflicts with another declaration in the generated file). Imports are emitted only for mapped types that the package's API references. Relative `from` specifiers (such as `./types`) are written to the generated file unchanged, so they resolve relative to the generated output file rather than `expo-module.config.json`.

After writing, the command lists every declaration with its kind, TypeScript name, and the Swift file it came from, grouped by file. A Swift type the scanner cannot express in TypeScript renders as `unknown`, and the command prints a warning naming the Swift file and member so the gap is visible.

The scan skips `node_modules`, `Pods`, `.build`, and `.git`, and also test and example directories (`Tests`, `UITests`, `__tests__`, `__mocks__`, `example`, `examples`, `e2e`), whose sources are not part of the package's product. A package that only declares modules in such directories, like the test fixtures in `expo-modules-core`, therefore generates nothing.

### `expo-modules mockgen [packageDir]`

Generates the Jest mocks of the native API that an Expo module exports to JavaScript. jest-expo loads them in the tests of the package and of the apps that use it. The command scans the Swift sources like `typegen` does, and writes one TypeScript file, `mocks/native.generated.ts` by default:

- Each `public` or `open` `@ExpoModule` module becomes a class with the JS name of the module, which extends `NativeModule`. jest-expo creates one instance of it. Like `NativePackage`, the mocks leave out the other modules, because autolinking doesn't register them.
- Each `@SharedObject` and `@JSClass` class becomes a class with its JS name. A class extends the mock of its superclass. A shared object without one extends `SharedObject`, or `SharedRef` with its `nativeRefType`. A class with a `@JS init` has a constructor with its parameters. The parameters are optional, so a subclass can call `super()` without arguments.
- The `views` export has the `public` and `open` `@ExpoView` views, with the `@JS` properties and functions that jest-expo puts on the ref of the view. jest-expo reads this export as the views of the package, so a module or class with the JS name `views` gets no mock.
- Like the types, the mocks leave out the properties and functions with a JS name that starts with `__`.

```sh
expo-modules typegen packages/expo-clipboard
expo-modules mockgen packages/expo-clipboard
```

A function returns a default value of its result type: `false`, `0`, `''`, `null` for an optional, an empty array or object, the first case of an enum, a record with its required fields, or a new instance of a mock class. An `async` function returns a promise of that value. A property starts with such a value, except when the value would create an instance of the class of the property again, or of a class that the file declares later. Such a property starts as `undefined`, and the command prints a warning: set the property in `mocks/native.ts` if a test reads it. jest-expo replaces each function with a mock function, so a test can change what it returns. The file imports the types of records, enums, unions, and events from the file that `typegen` writes, so run `typegen` first. When the mocks import a type and that file is missing, the command prints a warning. The mocks don't use `typegen.types`: a type that it maps is `unknown` in the mocks, and its default value is `undefined`.

jest-expo loads `mocks/native` from the package: a file, or a folder with an index file. When it is missing, the command creates `mocks/native.ts`, which exports everything from the generated file. The command never changes `mocks/native.ts` after that, so write the changes to the mocks there. A class with the same name as a generated one replaces it, and so does a `views` export:

```ts
import {
  ExpoClipboard as GeneratedExpoClipboard,
  views as generatedViews,
} from './native.generated';

export * from './native.generated';

export class ExpoClipboard extends GeneratedExpoClipboard {
  override async getStringAsync() {
    return 'Hello';
  }
}

export const views = {
  ...generatedViews,
  ClipboardPasteButton: {
    async focus() {},
  },
};
```

A module has the classes of `@ExpoModule(classes:)` as members, and these members are the generated classes. The generated functions and property values also create instances of the generated classes. So when `mocks/native.ts` replaces a class, also replace the member in a subclass of the module, and override the functions and properties that return an instance of the class.

The command runs on the same platforms as `typegen`, and it uses the same `expo-modules-macros` version.

Options:

- `-o, --out <path>`: the TypeScript file to write, relative to the package directory. Defaults to `mocks/native.generated.ts`.
- `--types <path>`: the file that `typegen` writes, which the mocks import their types from, relative to the package directory. Like `typegen`, defaults to `typegen.output` in `expo-module.config.json`, or `src/package.generated.ts`.
- `--scanner <path>`: path to the Expo Modules scanner executable. Defaults to the scanner that ships with the `expo-modules-macros` version that `expo-modules-core` depends on.
- `--check`: verify that the files are up to date without writing them. Exits with code 1 when the generated file is missing, outdated, or no longer needed, or when `mocks/native` is missing.

### `expo-modules swift:expand <path...>`

Prints the code that the Expo Modules macros generate for Swift sources, as "Expand Macro" does in Xcode, but in a terminal and without a build. A path is a `.swift` file or a directory. In a directory, only the files that use one of the macros are expanded, and the same directories as in `typegen` are skipped. The command prints the expanded source to stdout and the macro diagnostics to stderr, in the compiler's `<file>:<line>:<column>: error: <message>` format. It exits with code 1 when there is an error.

```sh
expo-modules swift:expand ios/HapticsModule.swift
expo-modules swift:expand --symbol HapticsModule.impactAsync ios/HapticsModule.swift
```

`--symbol` limits the output to one declaration. A type (`HapticsModule`, `HapticsModule.ImpactStyle`) prints the expanded type and the extensions that its macros add. A member (`HapticsModule.impactAsync`) prints its type with only that member, so the generated code is the code for that member.

The macros read only the syntax tree, so the expansion is what the compiler gets. Two things can differ: the names that a macro makes unique, and the conformances that a type inherits from somewhere else. Errors that need type checking still need a build.

### `expo-modules swift:check [path...]`

Checks Swift sources for the errors and warnings of the Expo Modules macros, without a build. It takes the same paths as `swift:expand`, and checks the current directory when there is none. It prints only the diagnostics and a summary, and exits with code 1 when there is an error, so a CI job or a coding agent can check a module before an Xcode build.

```sh
expo-modules swift:check
expo-modules swift:check --symbol HapticsModule.impactAsync ios
```

With `--fix`, the command first applies the Fix-Its of the diagnostics to the files in place, and prints each one. Then it checks the files again and prints the diagnostics that are left: those without a Fix-It, and those whose Fix-It it skipped, for example because the diagnostic has more than one Fix-It to choose from. It doesn't format the files. `--fix` can't be combined with `--json`.

```sh
expo-modules swift:check --fix ios
```

Both commands use the `expo-modules-macros` version that the package's `expo-modules-core` depends on, as `typegen` does, and need version 0.27.0 or later. They find it from the first path.

Options of both commands:

- `--symbol <name>`: only a type or a member, and only its diagnostics. Repeatable.
- `--json`: print a JSON report with the expansions and diagnostics instead of text. The exit code is then 0 also when there is an error.
- `--scanner <path>`: path to the Expo Modules executable. Defaults to the one that ships with the `expo-modules-macros` version that `expo-modules-core` depends on.

## Contributing

Contributions are very welcome! Please refer to guidelines described in the [contributing guide](https://github.com/expo/expo#contributing).
