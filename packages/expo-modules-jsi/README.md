<p>
  <a href="https://docs.expo.dev/modules/">
    <img
      src="../../.github/resources/expo-modules-jsi.svg"
      alt="expo-modules-jsi"
      height="64" />
  </a>
</p>

`expo-modules-jsi` provides type-safe Swift bindings to React Native's JSI (JavaScript Interface) C++ library. It lets native Swift code interact with the JavaScript runtime (Hermes) through a Swift-first API and is the foundation that newer parts of [`expo-modules-core`](../expo-modules-core) build on.

This package has no JavaScript runtime code. It is consumed natively on Apple platforms via CocoaPods or Swift Package Manager, and the npm package only exists so the native sources can be autolinked into your app.

# Installation

This package is not meant to be installed directly. It ships as a transitive native dependency of [`expo-modules-core`](../expo-modules-core), which is included in any Expo project. Adding it to your app's `package.json` is unnecessary and unsupported.

# Public API

- `JavaScriptRuntime`: entry point for evaluating scripts, scheduling work on the JS thread, and creating values.
- `JavaScriptValue`, `JavaScriptObject`, `JavaScriptArray`, `JavaScriptFunction`, `JavaScriptArrayBuffer`, `JavaScriptTypedArray`, `JavaScriptPromise`, `JavaScriptBigInt`, `JavaScriptSymbol`, `JavaScriptError`, `JavaScriptWeakObject`: non-copyable (`~Copyable`) wrappers around their JSI counterparts.
- `JavaScriptRef<T>`: turns any of the above into a reference type for use in escaping closures and containers.
- `JavaScriptCallback`: a JavaScript function that native code can keep and call later from any thread, waiting for the result, awaiting it, or not waiting at all. It keeps the function alive until it's released, and throws once the runtime is gone.
- `JavaScriptRepresentable`: protocol for converting Swift types to and from JS values, with default implementations for primitives, `String`, `Array`, `Dictionary` and `Optional`.
- `JavaScriptDecodable`, `JavaScriptEncodable` and their `JavaScriptCodable` composition: coding layer with conformances for stdlib types, `Data`, `Date` and `Task`. `JavaScriptUndefined` is the codable native counterpart of `undefined`.
- `@JavaScriptActor`: global actor that enforces JS-thread isolation at compile time. Its executor is synchronous (no thread hopping), so code must be placed on the JS thread externally, with `runtime.schedule()` or `runtime.execute()`.
- Error bridging: `capturingCppErrors()` converts C++ exceptions into Swift errors, and `CppError` provides thread-safe C++ exception storage.

# Swift and C++ configuration

- **Swift 6** language mode (`swiftLanguageModes: [.v6]`), which implies complete concurrency checking
- **C++20** standard
- **Platforms:** iOS 16.4+, tvOS 16.4+, macOS 13.4+
- **Library evolution** enabled for binary framework distribution
- Upcoming Swift features: `NonisolatedNonsendingByDefault`, `InferIsolatedConformances`

C++ interoperability is enabled with `.interoperabilityMode(.Cxx)`, and `apple/APINotes/jsi.apinotes` controls how individual JSI types surface in Swift.

# Building

The package can't be consumed from sources directly: it relies on Swift/C++ interop, which is a per-target compiler setting. Source distribution would force every Expo module that depends on it, and transitively the host app, to enable Swift/C++ interop too, which is invasive and significantly increases build times for each module. Instead, the sources are compiled into a binary `ExpoModulesJSI.xcframework` that consumers link against, so Swift/C++ interop stays contained inside this package.

For SwiftPM apps and framework targets such as expo-brownfield, [Expo’s build phase](../expo/scripts/spm/script-phases.js) runs [the SwiftPM build script](./apple/scripts/build-swiftpm-app-phase.sh) with `RN_DIR` set. Each target links ExpoModulesJSI from `BUILT_PRODUCTS_DIR`. Only app targets (`WRAPPER_EXTENSION=app`) embed and sign it because the App Store rejects frameworks nested inside frameworks or app extensions.

For CocoaPods apps, [the podspec](./apple/ExpoModulesJSI.podspec) configures the build:

- A `script_phase` runs `apple/scripts/build-xcframework.sh` before headers on every build of the host app. The script invokes SPM under the hood, applies hash-based caching to skip rebuilds when sources haven't changed, and produces additive per-platform slices in `apple/Products/ExpoModulesJSI.xcframework`.
- [Expo Autolinking](../expo-modules-autolinking/scripts/ios/cocoapods/installer.rb) creates a stub so CocoaPods generates the copy and embed phases before the first build. The podspec’s `prepare_command` is a fallback because CocoaPods skips it on cache hits.
- The xcframework is declared as `vendored_frameworks`, so dependents see it as a regular binary dependency with no interop flags of their own.

For a manual build, install the [host app’s Pods](#testing) and run `pnpm build:xcframework` in this package. Set `PLATFORM_NAME=iphonesimulator` to build only the simulator slice. Use `pnpm clean` to remove local caches and artifacts.

# Testing

Tests live in `apple/Tests/` and use the Swift Testing framework. Benchmarks live in `apple/Benchmarks/` and are gated on an environment variable, so a regular test run builds but skips them.

```sh
pnpm test:integration    # run the test suite on an iOS Simulator
pnpm benchmark           # run the benchmarks in Release on Mac Catalyst
```

Both run against an installed host app's `Pods` directory, which defaults to `apps/bare-expo/ios/Pods`. Set `PODS_ROOT` to point at a different one and `DESTINATION` to choose another xcodebuild destination. Extra arguments are forwarded to `xcodebuild`, for example `pnpm test:integration -only-testing Tests/JavaScriptValueTests`.

## Writing benchmarks

Extend the serialized `JSIBenchmarks` suite. Use [`benchmarkCase`](./apple/Benchmarks/BenchmarkRunner.swift) for a fresh runtime in a high-priority task. Run exactly the supplied iteration count in Swift or pass it to a JavaScript driver. [HostFunctionBenchmarks](./apple/Benchmarks/HostFunctionBenchmarks.swift) shows how to measure the driver loop separately.

Prefer Mac Catalyst for more consistent measurements. Past runs varied less on Catalyst than on the iOS Simulator. Compare medians on the same destination and treat differences within normal run-to-run variation as noise.

# Using JSI types from a module

Module authors don't import `ExpoModulesJSI` directly. `expo-modules-core` re-exports its types, so `import ExpoModulesCore` is enough. The Expo Modules API marshals JSI values automatically when you declare them in a `ModuleDefinition`:

```swift
import ExpoModulesCore

public class MyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MyModule")

    Function("printString") { (value: JavaScriptValue) in
      print(value.getString())
    }
  }
}
```

For lower-level access, reach the runtime through the module's `appContext`. Calls into JSI must happen on the JS thread, so wrap them in `execute` (synchronous, returns a value) or `schedule` (asynchronous, fire and forget):

```swift
AsyncFunction("evaluate") { (source: String) -> Int in
  guard let appContext else {
    throw Exceptions.AppContextLost()
  }
  let runtime = try appContext.runtime

  return try runtime.execute {
    try runtime.eval(source).getInt()
  }
}
```

# Contributing

Contributions are very welcome! Please refer to the guidelines described in the [contributing guide](https://github.com/expo/expo#contributing).
