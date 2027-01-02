# jest-expo

A [Jest](https://facebook.github.io/jest/) preset to painlessly test your Expo / React Native apps.

### Installation

- To install the compatible version of `jest-expo` and `jest` for your project, run: `npx expo install jest-expo jest`.
- Add the following config to `package.json`:

  ```json
  "scripts": {
    ...
    "test": "jest"
  },
  "jest": {
    "preset": "jest-expo"
  }
  ```

- Create a `__tests__` directory anywhere you like and a `Example-test.js` file inside of it, and add this code:

  ```js
  it('works', () => {
    expect(1).toBe(1);
  });
  ```

- Run `npm test` and it should pass

> You can use a different version of `jest` than the one that is installed with `expo install`, but keep in mind that the SDK and `jest-expo` are built against that version.

## Platforms

You can use `jest-expo` to test any Expo supported platform. For legacy purposes `jest-expo` runs your tests in the standard React Native environment (iOS).
The recommended way to test your project is with `jest-expo/universal` which runs your tests with every Expo supported platform. Currently this includes iOS, Android, web, and Node (which is used for testing SSR compliance).

Pressing **X** will open a platform-selection dialog that you can use to test individual platforms. You can also create a custom Jest config and combine the individual platforms with `jest-expo/ios`, `jest-expo/android`, `jest-expo/web`, and `jest-expo/node`.

### Snapshots

Because a test is run with multiple different platforms, `jest-expo` saves snapshots using the name of the platform as the extension. This is very useful for testing something like view styles, which are computed differently across web and native.

Here is an example output:

|- `View-test.tsx`
|-- `__snapshots__/View-test.tsx.snap.android`
|-- `__snapshots__/View-test.tsx.snap.ios`
|-- `__snapshots__/View-test.tsx.snap.node`
|-- `__snapshots__/View-test.tsx.snap.web`

### Extensions

To test specific platforms you can use the following extensions:

- iOS: `-test.ios.*`, `-test.native.*`
- Android: `-test.android.*`, `-test.native.*`
- web: `-test.web.*`
- Node: `-test.node.*`, `-test.web.*`

### Mixing runners

If you don't want to use every runner you can always mix runners by using the `projects` field of your Jest config. This will only work with single-runner projects like `jest-expo/ios`, `jest-expo/android`, `jest-expo/web`, and `jest-expo/node`.

```diff
"jest": {
-  "preset": "jest-expo/universal"
// Skip web and Node tests
+ "projects": [
+    { "preset": "jest-expo/ios" },
+    { "preset": "jest-expo/android"}
+ ]
},
```

### Testing JSX Components

To test the output of your React components you can use the library **jest-expo-enzyme**, which extends `jest-expo` and adds universal [Enzyme](https://airbnb.io/enzyme/) support.

### ⚙️ Configuring your preset

When building a custom preset you may want to use some of features provided by this preset. You can access these features through the `jest-expo/config` directory.

#### `getWatchPlugins(jestConfig)`

When given an existing Jest config this will return the `watchPlugins` used in `jest-expo`. This reads the `projects` field to determine which watchPlugins to return for single-project and multi-project configs.

Currently this returns type-ahead plugins for all projects:

- `jest-watch-typeahead/filename`
- `jest-watch-typeahead/testname`

And a custom platform selection dialog for universal multi-projects:

- `jest-watch-select-projects`

#### `withWatchPlugins(jestConfig)`

Given a Jest config, this will ensure any existing `watchPlugins` are safely merged with `getWatchPlugins(jestConfig)`.

#### `getWebPreset()`

Alternative to `jest-expo/web`. This runs in a JSDOM environment for testing **Expo web**.

#### `getIOSPreset()`

Alternative to `jest-expo/ios`. Runs in a mock native environment.

#### `getAndroidPreset()`

Alternative to `jest-expo/android`. Also runs in a mock native environment.

#### `getNodePreset()`

Alternative to `jest-expo/node`. This runs in a Node environment for testing **SSR**.

### Learning Jest

[Read the Jest documentation](https://facebook.github.io/jest/)

## Mocks of Expo Modules API 2.0 packages

A package with modules of the Expo Modules API 2.0 provides its mock in its `mocks/native` file (`.ts` or `.js`). The file exports a class for each module and shared object, and the views of the package:

```ts
export class ExampleModule extends globalThis.expo.NativeModule<ExampleModuleEvents> {
  isAvailable(): boolean {
    return false;
  }
}

export class ExampleSession extends globalThis.expo.SharedObject {
  close(): void {}
}

export const views = { ExampleView: {}, ExamplePlayerView: { play() {} } };
```

- `views` is an array of view names, or an object with the `@JS` functions of each view.
- On iOS, `requireNative` and `requireOptionalNative` return the package object: one instance of each module, the shared object classes, the other exports and a component for each view.
- On Android, the package object has only the modules, the same as in an app. A package has it only when all its Android modules use the Expo Modules API 2.0, so its `expo-module.config.json` has `android` in `platforms` and no modules in `android.modules`. Read the modules of other packages with `requireNativeModule`.
- `expo-modules mockgen` generates the mocks from the Swift code, and the tests for Android use the same `mocks/native` file. When the Android modules are different, add a `mocks/native.android` file, which Jest loads on Android instead. In this file, import the generated mocks from `./native.generated`, because `./native` is the file itself.
- On iOS and Android, `requireNativeModule` from the code of the package returns the same module instance. Other code, for example a test file, gets the module from the package object.
- The methods of the classes and the functions of the views are `jest.fn` mocks that call the functions of the file by default. Functions in class fields don't become mocks. A test changes a result through the mock, for example `jest.mocked(ExampleModule.isAvailable).mockReturnValue(true)`.
- When Jest's `resetMocks` option removes the implementations of the mocks, jest-expo gives them back before each test, before the hooks of the test file. A `jest.resetAllMocks()` call in a test file removes them until the next test, so a `beforeEach` hook that calls it removes them in every test. Use `jest.clearAllMocks()` in such a hook.
- The package objects and the module instances, with their listeners, last for the whole test file, also after `jest.resetModules()`. A view uses the React of the `expo-modules-core` that was loaded last, so after `jest.resetModules()`, load React and the test renderer again too.
- A package that a test assigns to `globalThis.expo.packages[name]`, or replaces with `jest.replaceProperty`, wins over the mock in `requireNative` and `requireOptionalNative`. `requireNativeModule` still returns the module of the mock. `delete` removes a package that the test assigned. Without such a package, it removes the mock until the test assigns a package. Assigning the mock again, as `jest.replaceProperty` does when it restores a package, gives the package back to the mock.
- To replace a view in one test, use `jest.spyOn(nativePackage, 'ExampleView', 'get').mockReturnValue(CustomView)`. A component that a test assigns to a view stays until the end of the test file.
- When a package has no `mocks/native` file, `requireNative` throws an error that tells how to add a mock.
- In `mocks/native`, import only types from the code of the package. When the code of the package reads the package while its mock loads, the mock fails to load.
- Jest must transform a TypeScript mock. The `transformIgnorePatterns` of the preset transform only some packages, for example the packages whose names start with `expo` or `@expo`. For other packages, add an exception to the Jest config of the app.
- The `$local` package of the local modules of an app has no mock.

## Regenerating native module mocks

The mocks in `src/preset/moduleMocks/expoModules.js` are reflected from the native module
registry of a bare dev build.

1. Build and run `apps/bare-expo` on an iOS simulator.
2. In native-component-list, open APIs → Expo Modules Core → Jest Mock Generator.
3. The generated `module.exports = …` is copied to your clipboard.
4. Paste it over `src/preset/moduleMocks/expoModules.js`.
5. Format it: `pnpm format src/preset/moduleMocks/expoModules.js`.
6. Review the diff for unrelated changes to device-specific values such as `deviceYearClass`.
7. Verify: `et check-packages jest-expo`.

The generator reflects only the modules linked into `bare-expo` (the full SDK, via its
`native-component-list` dependency), so a module missing from that app is missing from the mocks.
