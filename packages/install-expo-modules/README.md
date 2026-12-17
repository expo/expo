<!-- Title -->
<h1 align="center">
👋 Welcome to <br><code>install-expo-modules</code>
</h1>

<p align="center">A tool for existing React Native projects to adopt <a href="https://docs.expo.dev/versions/latest/">expo-modules and SDK easier</a>.</p>

<!-- Body -->

# Usage

Just to run `install-expo-modules` command in your project:

```sh
npx install-expo-modules
```

After that, you can add other expo-modules you need, e.g. `expo-device`:

```sh
npx expo install expo-device
```

# What did `install-expo-modules` do for your project

- Install [`expo`](https://www.npmjs.com/package/expo) package for necessary core and react-native autolinking.
- Modify your project files to adopt expo-modules. If your project is managed by `git`, you can use `git diff` to review whatever `install-expo-modules` do for you.
- Since expo-modules' minimal iOS version requirement may be higher than React Native core's, if your ios deployment target is lower, this tool will upgrade your deployment target.
- `pod install` at last to update linked modules for iOS.

# Contributing

After each change, run `pnpm build` in `packages/install-expo-modules`. Use a disposable React Native Community CLI app because the installer changes project files and installs dependencies.

From the app root, run the installer by its absolute path.

```sh
node /path/to/expo/packages/install-expo-modules/bin/install-expo-modules.js .
```

Write unit tests for your changes and run them with `pnpm test` in `packages/install-expo-modules`.
