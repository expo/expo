type ErrorType =
  | 'android-task-repo'
  | 'android-directory-not-found'
  | 'android-library-unknown-error'
  | 'android-library-not-found'
  | 'ios-artifacts-directory-unknown-error'
  | 'ios-directory-not-found'
  | 'ios-directory-unknown-error'
  | 'ios-framework-not-found'
  | 'ios-framework-nested-frameworks'
  | 'ios-hermes-framework-not-found'
  | 'ios-host-provided-without-prebuilds'
  | 'ios-pod-install-cancelled'
  | 'ios-prebuilds-spm-dep-flavor-mismatch'
  | 'ios-prebuilds-spm-dep-missing'
  | 'ios-scheme-name-collision'
  | 'ios-scheme-not-found'
  | 'ios-swiftpm-host-provided-unsupported'
  | 'ios-swiftpm-manifest-invalid'
  | 'ios-swiftpm-manifest-version-unsupported'
  | 'ios-swiftpm-not-set-up'
  | 'ios-swiftpm-xcframeworks-not-found'
  | 'ios-workspace-not-found'
  | 'ios-workspace-unknown-error'
  | 'package-not-installed'
  | 'plugin-not-configured'
  | 'prebuild-cancelled';

class CLIError {
  private static readonly errorSymbol: string = '✖';
  private static readonly errorMessages: Record<ErrorType, string> = {
    'android-task-repo':
      'At least one task or repository must be specified. The app config declares no local Maven repositories to default to, and remote repositories are never published to implicitly — pass `--repo <name>` or `-t <gradle task>` explicitly.',
    'android-directory-not-found': 'Cannot find `android` directory in the project',
    'android-library-unknown-error': 'Unknown error occurred while finding brownfield library',
    'android-library-not-found': 'Could not find brownfield library in the project',
    'ios-artifacts-directory-unknown-error':
      'Unknown error occurred while creating artifacts directory',
    'ios-directory-not-found': 'Cannot find `ios` directory in the project',
    'ios-directory-unknown-error': 'Unknown error occurred while finding brownfield iOS scheme',
    'ios-framework-not-found':
      'Could not find the compiled brownfield framework in the Xcode build products directory (checked the products root and XCFrameworkIntermediates/). This usually means the xcodebuild step failed or built a different scheme than expected. Re-run with --verbose to inspect the build log, and confirm the scheme name matches `ios.targetName` in your expo-brownfield plugin config. Missing framework',
    'ios-framework-nested-frameworks':
      'The compiled brownfield framework contains a `Frameworks` folder, and the App Store rejects a framework that contains other frameworks. A build phase of the brownfield target, such as an Embed Frameworks phase or a script phase, copied them into the framework. Remove that embed step and ship each nested framework as a separate xcframework that the host app embeds. If an Expo build phase embedded it, report a bug at https://github.com/expo/expo/issues. If no build phase embeds it anymore, the folder is left from an earlier build: delete the `Build/Products` folder that contains it and build again. Nested frameworks',
    'ios-hermes-framework-not-found': 'Could not find hermes framework in the project at path',
    'ios-host-provided-without-prebuilds':
      'ios.hostProvidedFrameworks is set but precompiled modules are not enabled. Without precompiled modules, third-party pods (like SDWebImage) are statically linked into the brownfield framework itself, so there is no separate xcframework to strip. Enable `ios.usePrecompiledModules: true` in expo-build-properties (run `pod install` afterwards), or remove ios.hostProvidedFrameworks from the expo-brownfield plugin config.',
    'ios-pod-install-cancelled':
      'Brownfield cannot be built without installing CocoaPods. Run `pod install` in the `ios/` and try again.',
    'ios-prebuilds-spm-dep-flavor-mismatch':
      'A shared SPM dependency xcframework is only available in a different build flavor than the requested one. Bundling it would mix debug and release binaries in the brownfield package. Re-run `pod install` with `EXPO_PRECOMPILED_FLAVOR` set to the requested flavor, run the precompile prebuild pipeline for that flavor, or ensure the consuming npm package ships `prebuilds/spm-deps/<dep>/<flavor>/<dep>.xcframework`. Mismatched dependency',
    'ios-prebuilds-spm-dep-missing':
      "Could not find a prebuilt xcframework for an SPM dependency declared by an Expo module. The brownfield Swift Package would ship without it, causing `Library not loaded: @rpath/...` at runtime in the host app. Either re-install the affected Expo module from a release published with bundled SPM deps (`bundleSharedDeps: true`), populate the monorepo's `packages/precompile/.build/.spm-deps/` cache, or set `EXPO_PRECOMPILED_MODULES_PATH` to a directory that contains `.spm-deps/<dep>/<flavor>/<dep>.xcframework`.",
    'ios-scheme-name-collision':
      'The brownfield target name collides with the name of a framework bundled into the package. The bundled module xcframework would overwrite the brownfield wrapper framework of the same name, producing a package that is missing the wrapper classes (e.g. `ReactNativeHostManager`). Rename `ios.targetName` in the expo-brownfield plugin config to a unique name (e.g. `MyAppKit`), run `npx expo prebuild --clean`, and build again. Colliding name',
    'ios-scheme-not-found': 'Could not find brownfield iOS scheme',
    'ios-swiftpm-host-provided-unsupported':
      'Could not exclude the host-provided frameworks from the brownfield framework. The project uses Swift Package Manager, and host-provided frameworks are not supported for Swift Package Manager projects yet. Remove `--host-provided` and ios.hostProvidedFrameworks from the expo-brownfield plugin config, or build from a CocoaPods project: add "ios": { "useCocoaPods": true } to the app config and run `npx expo prebuild --clean`.',
    'ios-swiftpm-manifest-invalid':
      "Could not read the list of React Native xcframeworks to ship with the brownfield framework. The `flavored-frameworks.json` manifest in `ios/build/xcframeworks` is not valid JSON or has no list of frameworks. React Native's Swift Package Manager setup writes this file, so the setup probably stopped before it finished, or the file was edited. Run `npx expo prebuild --platform ios` on macOS to set up Swift Package Manager again, then build again. Manifest",
    'ios-swiftpm-manifest-version-unsupported':
      'Could not read the list of React Native xcframeworks to ship with the brownfield framework. React Native wrote the `flavored-frameworks.json` manifest in a format that this version of expo-brownfield does not support. This version supports only format version 1. Upgrade expo-brownfield with `npx expo install expo-brownfield`, then build again. Manifest',
    'ios-swiftpm-not-set-up':
      'Could not build the brownfield framework because the iOS project is not set up for Swift Package Manager. The app config sets ios.useCocoaPods to false, so the project uses Swift Package Manager, but the Swift Package Manager setup has not run in the `ios/` directory. This happens when prebuild ran with `--no-install` or did not run on macOS. Run `npx expo prebuild --platform ios` on macOS without `--no-install`, then build again.',
    'ios-swiftpm-xcframeworks-not-found':
      "Could not find the React Native xcframeworks to ship with the brownfield framework. The project uses Swift Package Manager, and React Native's Swift Package Manager setup writes these xcframeworks and their `flavored-frameworks.json` manifest to `ios/build/xcframeworks`. That folder is missing or incomplete, for example after it was deleted or after a prebuild that could not finish the setup. Run `npx expo prebuild --platform ios` on macOS to set up Swift Package Manager again, then build again. Missing path",
    'ios-workspace-not-found':
      'Could not find a brownfield iOS workspace (`.xcworkspace`) in the `ios/` directory. This usually means `pod install` has not been run yet. Run `pod install` and try again.',
    'ios-workspace-unknown-error': 'Unknown error occurred while finding brownfield iOS workspace',
    'package-not-installed':
      'expo-brownfield is not installed in the project. Install it with `npx expo install expo-brownfield`',
    'plugin-not-configured':
      'expo-brownfield is not configured as a plugin. Add it to the `plugins` array in your app config',
    'prebuild-cancelled': 'Brownfield cannot be built without prebuilding the native project',
  };

  public static handle(error: ErrorType, errorMessage: string = '', fatal: boolean = true) {
    const message = errorMessage
      ? `${this.errorMessages[error]}: ${errorMessage}`
      : this.errorMessages[error];
    this.handleInternal(message, fatal);
  }

  private static handleInternal(message: string, fatal: boolean = true) {
    console.error(`${this.errorSymbol} Error: ${message}`);
    if (fatal) {
      process.exit(1);
    }
  }
}

export default CLIError;
