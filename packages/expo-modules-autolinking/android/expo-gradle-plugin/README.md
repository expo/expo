# Expo autolinking Gradle plugins

The [Gradle build](./settings.gradle.kts) contains three plugin subprojects and a shared library, `expo-autolinking-plugin-shared`. The `expo-autolinking-plugin` subproject provides both `expo-autolinking` and `expo-root-project`.

### `expo-autolinking-settings-plugin`

The settings plugin is an entry point for our setup. It should be applied to the root `settings.gradle` file of the application. 

Responsibilities:
- Add all modules into the project hierarchy; modules won't be added to the dependency graph. The `expo` package will depend on them rather than adding them directly to the app project.
- Add extra Maven repositories.
- Link and apply custom plugins.
- Expose autolinking configuration.

### `expo-autolinking-plugin`

This plugin shouldn't be applied directly by the end user. It'll be applied by the `expo` package.

Responsibilities:
- Ensure the dependencies are evaluated before the `expo` package.
- Add previously linked modules to the dependency graph.
- Create a task that will generate the package list file.

### `expo-root-project`

This plugin should be applied to the root `build.gradle` file of the application (the project templates already do this). It configures defaults that apply to the app and all of its modules.

Responsibilities:
- Define default versions shared across all projects (`compileSdkVersion`, `minSdkVersion`, `targetSdkVersion`, `buildToolsVersion`, `ndkVersion`, `kotlinVersion`, `kspVersion`), sourced from React Native's version catalog when available.
- Apply the root project's `ndkVersion` to every Android library module, so the app and its modules build with one NDK instead of AGP's default. A module that declares its own `ndkVersion` keeps it.
- Skip lint-vital analysis for autolinked native modules unless linting is enabled with the `expo.android.enableLint` Gradle property or the `EXPO_ANDROID_ENABLE_LINT` environment variable.
- Override the CMake version for every module when the `android.cmakeVersion` Gradle property is set.
- Set `CMAKE_OBJECT_PATH_MAX=1024` for modules that build native code with CMake, except on Windows, where CMake keeps its default object path shortening.

The `expo.android.cmakeObjectPathMax` Gradle property controls the `CMAKE_OBJECT_PATH_MAX` value:

| Value | Behavior |
| --- | --- |
| Unset or empty | Keeps CMake's default on Windows; uses `1024` elsewhere |
| Integer greater than or equal to `128` (CMake's minimum) | Uses the given value |
| `0` | Opts out; keeps CMake's platform defaults |

Set the property in the app's `gradle.properties` file, for example `expo.android.cmakeObjectPathMax=2048`, or pass it on the command line with `-Pexpo.android.cmakeObjectPathMax=2048`. A module that passes its own `-DCMAKE_OBJECT_PATH_MAX` argument in `externalNativeBuild.cmake.arguments` overrides the value for that module, since its argument comes later on the CMake command line.

Raising `CMAKE_OBJECT_PATH_MAX` lets CMake generate longer object file paths, but does not change what Ninja or Windows can handle. Before raising the limit on Windows, enable Windows long paths and use `android.cmakeVersion` to select a CMake package that bundles Ninja 1.12 or newer. The Android Gradle plugin's default CMake 3.22.1 bundles Ninja 1.10.2.

### `expo-max-sdk-override-plugin`

The settings plugin applies `expo-max-sdk-override-plugin` to the app. If one manifest limits a permission with `android:maxSdkVersion` and another requests it without a limit, the plugin removes the limit from the merged manifest.

## Testing

If you changed the autolinking JavaScript, run `pnpm build` in `packages/expo-modules-autolinking` first. The settings plugin’s TestKit fixture runs the built CLI from this checkout.

Run the tests for all four subprojects from the repository root.

```sh
apps/bare-expo/android/gradlew -p packages/expo-modules-autolinking/android/expo-gradle-plugin test
```
