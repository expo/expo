# Expo SwiftPM autolinking plugin

This preview plugin is discovered by React Native's `react-native spm` tooling
through `swiftpmConfig` in `expo/package.json` (React Native 0.89 and later) or
the `spm` block in `expo/react-native.config.js` (React Native 0.88). It contributes Expo source packages,
the generated `ExpoModulesProvider.swift`, and precompiled Expo frameworks.

## Precompiled framework contract

Every precompiled Expo framework is returned as one immutable pair:

```js
{
  id: 'expo-modules-core',
  frameworkName: 'ExpoModulesCore',
  linkage: 'dynamic',
  flavors: {
    debug: '/absolute/path/ExpoModulesCore.xcframework',
    release: '/absolute/path/ExpoModulesCore.xcframework',
  },
}
```

Both flavors are mandatory. A partial build, relative path, wrong XCFramework
name, missing `Info.plist`, or non-dynamic declaration aborts autolinking. The
plugin does not create or mutate a “current flavor” symlink.

Artifact lookup is deterministic:

1. `EXPO_PRECOMPILED_MODULES_PATH/<package>/output/<flavor>/xcframeworks`
2. `packages/precompile/.build/<package>/output/<flavor>/xcframeworks`
3. `<installed-package>/prebuilds/output/<flavor>/xcframeworks`

An artifact may be an expanded `.xcframework` or a bundled `.tar.gz`. Bundled
tarballs are expanded into `ios/build/expo-xcframeworks` before the plugin
returns, so `spm add` and `spm update` always receive both real paths. Expo's
prebuild command builds Debug and Release by default; do not use a single-flavor
prebuild for an app that consumes the SwiftPM plugin.

Lookup runs for **every** resolved pod except ExpoModulesJSI (see below), not
just the core frameworks. Any module with a `spm.config.json` product is
consumed as a precompiled framework the moment its artifact exists — no
`Package.swift` is generated for it, and none is needed. The exception is a
module the app lists in its `buildFromSource` autolinking option (see below).
Path 3 is the
published-package case: a module shipping
`prebuilds/output/<flavor>/xcframeworks` is picked up with no local build.

React Native normalizes the declared pairs into immutable app-local Debug and
Release slots. Xcode then selects, exact-links, embeds, and signs the right slot
for each configuration. Configurations containing `debug` or `development` use
Debug; all others use Release. Adding, removing, or changing a flavored Expo
framework requires `node <path to react-native>/scripts/setup-apple-spm.js update`,
run from the app root; build-time `spm sync` only refreshes invariant source/codegen
output. The command runs React Native's script directly, because Expo apps do not use
`@react-native-community/cli`, the wrapper that provides `react-native spm`.

## SwiftPM graph

Flavored runtime frameworks are not SwiftPM products or binary targets. The
plugin creates a binary-free compile interface tree containing their public
headers, module maps, and Swift module interfaces. Expo source packages compile
against that stable tree, while React Native owns the runtime link/embed path
for these per-configuration frameworks. A framework with one binary for every
configuration, such as expo-sqlite's `vec.xcframework`, is a SwiftPM binary
target instead, and Xcode links and embeds it.

Every Expo source target uses exactly the products supplied in
`context.react.products`: `ReactHeaders`, `ReactNativeHeaders`,
`ReactNativeDependenciesHeaders`, and `ReactAppHeaders` when available. The
ExpoModulesCore module map itself declares `use React`, so these invariant
carriers are needed even when a module does not import React directly. The
plugin does not infer runtime React or Hermes products.

## ExpoModulesJSI

ExpoModulesJSI is never linked as a precompiled framework, even when a Debug and
Release pair exists, because it must be compiled against the app's React Native.
npm ships only its headers, `ExpoModulesJSIHeaders`, found with the lookup above
in `headers/xcframeworks`. The plugin wraps them in a generated
`ExpoModulesJSIHeaders` package that every Expo source package depends on, and
adds the app target build phase "Build ExpoModulesJSI". Before the app's sources
compile, the phase finds the installed `expo-modules-jsi` and runs its
`apple/scripts/build-swiftpm-app-phase.sh`, which builds the framework into the
build folder, then copies it to where the app links and embeds it. Prebuild
copies the phase to framework targets, such as the expo-brownfield framework.
There, the phase only copies the framework to where the target links it: the App
Store rejects a framework inside another framework, so the host app embeds
ExpoModulesJSI. When the headers carry an `expo-package.json` version stamp, sync
fails if that version differs from the installed `expo-modules-jsi` or from the
copy the phase builds.

## Modules built from their checked-in Package.swift

The plugin decides each module in this order:

1. When a precompiled artifact exists, the module is linked precompiled, unless
   the app lists it in `buildFromSource`.
2. Otherwise, when its `Package.swift` depends on the `ExpoModulesCoreHeaders`,
   `ExpoModulesWorkletsHeaders`, `ExpoUIHeaders`, `EASClientHeaders`,
   `EXUpdatesInterfaceHeaders`, `EXManifestsHeaders`,
   `ExpoStructuredHeadersHeaders` or `ExpoMediaSessionHeaders` product, the
   plugin builds it from that manifest as it stands. The manifest compiles
   against the headers xcframework of each product it depends on, and of each
   product those depend on. `ExpoModulesWorkletsHeaders`, `ExpoUIHeaders`,
   `EASClientHeaders`, `EXUpdatesInterfaceHeaders`, `EXManifestsHeaders` and
   `ExpoMediaSessionHeaders` depend on `ExpoModulesCoreHeaders`, and
   `ExpoUIHeaders` also depends on `ExpoModulesWorkletsHeaders`.
   `ExpoStructuredHeadersHeaders` depends on no
   other headers product. `ExpoModulesCoreHeaders` brings the
   `ExpoModulesJSIHeaders` xcframework along. `ExpoModulesCoreHeaders`
   depends on the `expo-modules-macros` package, so SwiftPM builds the Expo macro
   plugin and loads it into the module with no compiler flags in its manifest.
   `ExpoModulesCoreHeaders` also depends on React Native's header products, so a
   module that imports React gets them through it and does not name React Native
   in its manifest.
3. Otherwise its `Package.swift` is mirrored into a generated package, or a
   pure-Swift module gets a generated package over its sources.

A manifest built as it stands is linked at `<outDir>/direct/<npm package name>`,
a symlink to the module root, next to the headers packages the plugin emits in
`direct/`. Link names are not flattened, so a scoped package
lands at `direct/@scope/pkg`. SwiftPM resolves the manifest's relative paths
from the link, not from the module's real directory, so the path to the headers
package depends on that depth: `../ExpoModulesCoreHeaders` for an unscoped
package, `../../ExpoModulesCoreHeaders` for a scoped one.

`buildFromSource` is the option CocoaPods reads, from
`"expo": { "autolinking": { "buildFromSource": [...] } }` or its `"ios"`
section in the app's package.json. Each entry is a regular expression that must
match the whole pod name or npm package name. Under SwiftPM the entries are
JavaScript regular expressions, so Ruby-only syntax differs: `(?i)` fails the
sync with an error that names the invalid entry, and `\A` matches a literal `A`.
An entry that is a
module's pod name or npm package name, character for character, names it
exactly; any other entry is a pattern. An exact entry for ExpoModulesCore fails
the sync, because every module built from source compiles against the
precompiled ExpoModulesCore, unless React Native is built from source (see
below). A module named exactly that has an artifact but no
way to be built from source is reported with the reason, and the report asks to
remove the entry so the artifact is used. A module that only a pattern matches,
ExpoModulesCore included, is linked precompiled in that case, and one warning
names each such module and its entry.

## React Native built from source

`setup-apple-spm.js add --core source` builds React Native into the app target
instead of linking `React.framework`, and passes the plugin `context.core` as
`'source'`. Every precompiled Expo framework links `React.framework`, or an Expo
framework that does, so in this mode the plugin links none of them, and
`buildFromSource` has no effect. When `context.core` is absent or `'prebuilt'`,
nothing in this section applies.

- ExpoModulesCore and ExpoModulesWorklets are built by a package the plugin
  generates at `<outDir>/expo-source/expo-modules-core`. As `et prebuild` does, it
  takes the target layout from the checked-in `Package.swift` of
  expo-modules-core, and the compiler flags and system frameworks from its
  `spm.config.json`. The Swift macro plugin is a dependency of that package.
- A headers product such as `ExpoModulesCoreHeaders` depends on the package that
  builds the real product, so module manifests stay the same.
- Mirrored and pure-Swift packages depend on ExpoModulesCore directly. They are
  compiled with `EXPO_MODULES_CORE_FROM_SOURCE=1`.
- `#import <ExpoModulesCore/ExpoModulesCore-Swift.h>`, and the same path for every
  other Expo module, works in the app target and in the Objective-C of a package.
  A Swift target has no such header, so the plugin generates forwarding ones. The
  app target also gets a module map for each Swift module, from the generated
  package `<outDir>/expo-source/ExpoSwiftHeaders`, because Xcode passes those maps
  only to packages. The app target needs `$(GENERATED_MODULEMAP_DIR)` in its
  `HEADER_SEARCH_PATHS`. Objective-C++ in a package cannot import the header: Xcode
  compiles it without modules, and SwiftPM allows no search path to that directory.
- ExpoModulesJSI is still built by its app build phase, against the headers of
  the React Native source build. ExpoModulesCore uses `@_spi` declarations of
  ExpoModulesJSI, so the generated `ExpoModulesJSIHeaders` package holds a copy of
  the headers in which each `*.spi.swiftinterface` replaces the public interface.

The sync fails for a module that Swift Package Manager cannot build from source,
for a debug-only module such as expo-dev-menu, which is linked only as a prebuilt
pair, and for an app whose widget extension links expo-widgets, because React
Native links its source build into the app target only.

## Patched third-party packages

A module's `spm.config.json` can patch the `Package.swift` of a third-party
package with `manifestPatches` on an `spmPackages` entry. Each patch is a
literal find and replace of the first occurrence. No module uses
`manifestPatches` at present.

The plugin applies these patches at sync time, because Xcode resolves packages
before any build phase runs. For each entry with patches and an `exact`
version, `patched-packages.js` does these steps. It skips an entry whose
`autolinkWhen` is not met. For a variant that the app's Podfile properties
select, it uses the variant's `manifestPatches`.

1. It clones the package at that version, with submodules, into
   `<outDir>/patched/<repository name>`. A variant copy goes into
   `<outDir>/patched/<repository name>-<variant>/<repository name>`, because
   SwiftPM takes the package identity from the folder name. The sync needs
   `git` and network access the first time.
2. It applies the patches. A `find` that the manifest does not contain fails
   the sync with an error that names the package.
3. It adds the copy to the root manifest as a path dependency. A path package
   overrides the remote package with the same identity, so the module's
   checked-in `Package.swift` keeps its remote URL.

A later sync reuses the copy when the URL, the version and the patches are the
same. `et prebuild` applies the same patches with `applyManifestPatches` in
`tools/src/prebuilds/SPMBuild.ts`. Both copies of the rule are tested against
`__tests__/fixtures/manifest-patches/`.

## Build switches

A build switch is an app setting that changes what a module compiles, links,
or does. Under CocoaPods, a podspec or Expo's autolinking scripts read it, then
set a compiler flag or add or remove a pod. SwiftPM has no podspec, so the
switch needs another carrier: a way to reach the module. Pick the carrier with
these three rules, in this order:

1. **The switch adds or removes a dependency or a framework.** Use one of these
   carriers:
   - **`autolinkWhen` on one product in `spm.config.json`.** Use it for one
     optional product of a module. CocoaPods reads the same condition
     (`register_companion_pods` in `precompiled_modules.rb`). The plugin checks
     it only for a product that the module's checked-in `Package.swift`
     exports, and leaves that product out of the graph when the condition is
     not met. Example: the barcode scanner in
     `packages/expo-camera/spm.config.json`.
   - **`autolinkWhen` and `variants` on an `spmPackages` entry.** Use them to
     leave out a whole Swift package, or to swap it for a build with other
     patches. No module uses this carrier at present.
   - **A debug-only prebuilt pair.** Use it for code that must not ship in
     Release. The Debug flavor is the real framework. The Release flavor is an
     empty framework with the same headers and Swift module files. Example: the
     dev launcher and the dev menu. This is not available on `main` yet.
   - **The `ios.swiftPackages` option of expo-build-properties.** Use it when
     the app, not a module, adds a Swift package. Each entry names a package
     `url`, an exact `version`, and the `products` to link. This is not
     available on `main` yet.

   Do not use a binary target to add or remove a dependency. When a target
   depends on a target of a sibling product (another product of the same
   package), list that dependency in `spm.config.json`. Example:
   `ExpoCameraBarcodeScanning` lists `ExpoCamera` in its target dependencies.

2. **A precompiled module must honor the switch.** Write an Info.plist key with
   the module's config plugin, and read it at runtime. A compiler flag cannot
   change a framework that is already built. Example: the motion permission in
   `packages/expo-sensors/ios/MotionPermissionRequester.swift`. The dev-client
   network inspector switch will follow this rule through the Info.plist key
   `EXDevClientNetworkInspector` only, with no compiler define. This is not
   available on `main` yet (see Known gaps).
3. **Only a module built from source can honor the switch.** Use a generated
   settings package (see Settings packages). A Swift reader imports Swift
   constants. C cannot read a Swift constant, so a C or C++ reader gets macros
   that are generated from the same constants: a constant with a `macro` field,
   in a `<name>C` target. A settings package holds no binary targets.

An `autolinkWhen` condition on a Podfile property (`podfileProperty`) has two
forms. With `disabledValue`, the product is linked unless the property has
that value. With `equals`, the product is linked only when the property
has that value. A condition cannot have both. Example: `ExpoSQLiteVec` in
`packages/expo-sqlite/spm.config.json` uses `equals`. The `autolinkWhen` of an
`spmPackages` entry (rule 1) accepts the same two forms, but only on a Podfile
property.

A product declares each package in one `spmPackages` entry only. Two entries
with the same package identity (from the URL, in any letter case) or the same
`productName` could have different gates, variants or versions. `et prebuild`
fails on them, and the sync fails on them for a product that the app links. The check derives a package's identity from its
URL. SwiftPM can treat two different local file URLs, such as one with a
trailing `/.`, as one package, and the check does not catch that.

A variant of an `spmPackages` entry has a `when` condition in the `equals`
form. Within one product, a variant on a Podfile property must be selected
exactly when each gate on that property leaves its package out. So the
variant's `equals` is the same value as the `disabledValue` of each gate. These
rules follow:

- A package has at most one variant. The app links one build of a package. With
  two variants, the app would link the first variant that is selected, while a
  gate on the property of the other variant could leave out a package that this
  build needs.
- All variants on one property have the same `equals`.
- A variant cannot go with an `equals` gate on the same property, because a
  variant cannot be selected for "any value but this one".
- A variant cannot go on the package that the gate leaves out, because the
  app never links that variant.

The gates on a property that has no variant do not have to agree. Each gate
decides its own package, so one gate can have `equals: "av1"` and another
`equals: "h264"`.

`et prebuild` fails when a product breaks these rules. The sync fails when a
product that the app links breaks them. The check
sees one product of one `spm.config.json` only. If another module links the
gated package without the gate, the app still links that package.

A gate leaves a package out only of a manifest that the plugin generates. The
sync fails when a target of a checked-in `Package.swift` names a product of a
package that the gate leaves out. The sync fails only while the gate leaves
the package out. With an opt-out gate (`disabledValue`), a module author who
builds with the default Podfile properties does not see the error. With an
opt-in gate (`equals`), the author sees the error unless the property has the
gate's value. Keep gated products out of the targets of a checked-in
`Package.swift`.

A product with `manifestOnly: true` exists only in the module's checked-in
`Package.swift`. It has no pod and no prebuild unit, and it also sets
`sourceOnly: true`, so the prebuild flow skips it. CocoaPods autolinking
ignores the entry. The plugin reads only its `autolinkWhen` condition, to
decide whether the app links the product. A `podName` condition never matches
a `manifestOnly` product. Example: `ExpoSQLiteVec` in
`packages/expo-sqlite/spm.config.json`.

Every `autolinkWhen` switch and every rule 3 switch has a key in
`ios/Podfile.properties.json`. Read the key through `readPodfileProperties` in
`app-target.js`, so CocoaPods and SwiftPM give the same result. A debug-only
pair has no key, because the build configuration picks its flavor. Some
switches also have an environment variable:

- For precompiled modules, `precompiledModulesOffBy` in `plugin.js` follows the
  template Podfile. An `EXPO_USE_PRECOMPILED_MODULES` key of `"false"` wins,
  because EAS Build exports that variable. Otherwise, a variable that is set
  and is not `1` turns precompiled modules off.

For the other switches, the order is not decided yet. On `main`, the CocoaPods
code is not consistent:

- For `EX_DEV_CLIENT_NETWORK_INSPECTOR`, the template Podfile lets the variable
  win.
- `ExpoImage.podspec` lets the `expo-image.enable-libdav1d` key win over
  `EXPO_IMAGE_ENABLE_LIBDAV1D`.
- `EXUpdates.podspec` lets a variable only turn a switch on. When the variable
  is `1`, the key does not count.

A rule 2 key does not come from `Podfile.properties.json`. The config plugin
writes it into Info.plist from the app config. Example: `withSensors` writes
`ExpoSensors_disableMotionPermission` from the `motionPermission` option.

This section does not cover the `.xcconfig` files that the plugin writes into
the app, or build phases.

### Finding an optional part at runtime

A host module cannot refer to the types of a part that rule 1 can leave out,
because the reference fails to link when the part is missing. The host finds
the part at runtime in one of these ways:

- **The host looks up a class by name.** Use it when the host defines a
  protocol, and the optional part exposes one class that implements it under a
  fixed Objective-C name. Example: `BarcodeScanner.discoverProvider()` in
  `packages/expo-camera/ios/ExpoCamera/Current/BarcodeScanner.swift` calls
  `NSClassFromString("ExpoCameraZXingProvider")`.
- **The optional part registers itself from Objective-C `+load`.** Use it when
  the host keeps a registry and must not know the class name of the part.
  Example: the expo-location motion activity companion registers its provider
  with the host. This is not available on `main` yet.
- **The generated modules provider looks up `Module.Class`.** Use it for a
  module, app delegate subscriber, or React delegate handler of a debug-only
  package. Its empty Release flavor still imports, so only a runtime lookup
  tells whether the class is there. This is not available on `main` yet.
- **The host checks `Bundle(identifier:)`.** Use it when the optional part is
  a framework with no class to look up, such as a C library that the host
  loads by path. Example: expo-sqlite finds sqlite-vec with
  `Bundle(identifier: "sqlite-vec")`. This is not available on `main` yet.

### Known gaps

The plugin does not follow the rules everywhere yet. This list is not complete:

- These podspec switches set compiler flags and have no SwiftPM carrier:
  `expo.sqlite.enableFTS` and `expo.sqlite.customBuildFlags`.
- `updatesNativeDebug`, `updatesCustomInit`, and `updatesCopyEmbeddedAssets`
  reach `ExpoUpdatesSettings`, but expo-updates does not read that package yet.
- These rule 1 switches have no SwiftPM carrier: `expo.sqlite.useSQLCipher`,
  `expo.sqlite.withSQLiteVecExtension`, and
  `expo.updates.useThirdPartySQLitePod`.
- `ExpoLocation.podspec` changes `expo.location.motionActivityEnabled` into
  `-DEXPO_LOCATION_DISABLE_MOTION`, which removes the CoreMotion code. The
  checked-in `packages/expo-location/Package.swift` sets no define. So with
  `motionUsagePermission: false`, a SwiftPM build keeps the CoreMotion code,
  but the config plugin removes `NSMotionUsageDescription`.
- The plugin reads neither the `expo-image.enable-libdav1d` key nor the
  `EXPO_IMAGE_ENABLE_LIBDAV1D` environment variable. CocoaPods reads both to
  link `libdav1d`, which a SwiftPM build of expo-image does not include.
- The log-box switches (`EXPO_UNSTABLE_LOG_BOX`, `EXPO_DEVELOP_LOG_BOX`, and
  `EXPO_DEBUG_LOG_BOX`) have no `Podfile.properties.json` key. They are podspec
  compiler flags with no SwiftPM carrier, so a SwiftPM build leaves the log box
  out.
- The dev-client network inspector switch is a podspec compiler flag with no
  SwiftPM carrier. The plugin cannot link the dev launcher yet, because it has
  no `spm.config.json` or `Package.swift`. When it gets a precompiled
  framework, rule 2 applies.
- A patched copy of a third-party package (see Patched third-party packages)
  makes SwiftPM print `Conflicting identity for <package>`. SwiftPM says that
  this warning will become an error in a future version.

## Settings packages

A podspec can pass settings to its module as compiler flags, from environment
variables or `Podfile.properties.json`. A checked-in `Package.swift` cannot take
flags from the app. Instead it depends on a settings package by path, such as
`../ExpoUpdatesSettings`, and its sources read `public let` constants from that
module. The plugin generates the package in `direct/`, next to the headers
packages, and writes a file only when its contents change. A constant that the
podspec sets only for Debug builds is declared inside `#if DEBUG`. In Release, a
Bool constant is `false`, and an Int or a String constant is not declared. The
sync fails on a String value with a control character, such as a line break.

A settings package holds settings only, never a binary. An optional binary is a
separate product of the package that ships it. The plugin lists that product
only when its Podfile property turns it on, and SwiftPM builds and embeds a
product only when the app depends on it.

`ExpoUpdatesSettings` holds the flags `EXUpdates.podspec` sets:

- `nativeDebug`, Debug only: `EX_UPDATES_NATIVE_DEBUG=1`, or the
  `updatesNativeDebug` property is `"true"`.
- `customInit`: `EX_UPDATES_CUSTOM_INIT=1`, or `updatesCustomInit` is `"true"`.
- `copyEmbeddedAssets`: `EX_UPDATES_COPY_EMBEDDED_ASSETS=1`, or
  `updatesCopyEmbeddedAssets` is `"true"`.
- `assertInvalidState`: `EX_UPDATES_ASSERT_INVALID_STATE` is `1` or `true`.
- `usesDevClient`, Debug only: the dev client package is autolinked and
  `nativeDebug` is off. The dev client package is `expo-dev-client`, or the one
  the `expo.updates.devClientPackage` property names.

The sync fails when a manifest depends on `ExpoUpdatesSettings` and
`expo-updates` is not autolinked.

A settings package can also hold C macros for Objective-C sources. It then has a
second target, `<name>C`, in the same product. Its public header is
`<name>/<name>.h`. A String macro is a C string literal that holds the same
string as the Swift constant.

A Bool macro is `1` or `0`, and an Int macro is a decimal number. A String macro
can also name a C symbol, such as a function. Its value is then written without
quotes, and the sync fails when the value is not a C identifier. A constant that
the podspec sets only for Debug builds cannot be a macro.

`ExpoObserveSettings` holds the definitions `ExpoObserve.podspec` sets. Each one
is a Swift String constant, and a String macro in
`<ExpoObserveSettings/ExpoObserveSettings.h>`:

- `EXPO_OBSERVE_VERSION`: the version in the `package.json` of `expo-observe`, in
  the directory where autolinking found the module.
- `REACT_NATIVE_VERSION`, `EXPO_SDK_VERSION`: the version in the `package.json`
  of `react-native` and `expo` that the app resolves.
- `EAS_BUILD_ID`, as macro `EXPO_EAS_BUILD_ID`: the `EAS_BUILD_ID` environment
  variable. Neither is declared when the variable is unset or empty.

The podspec passes these macros as raw tokens, so an Objective-C source
stringizes a macro only when the header is missing.

The sync fails when one of these `package.json` files is missing, is not valid
JSON, or has no version. The files are watch paths, so a version change makes
the next build sync.

The sync reads `EAS_BUILD_ID` when it generates `ExpoObserveSettings`. React
Native syncs the packages again only when a file changes, so a local rebuild
keeps the old ID until the next sync. CocoaPods does the same: it reads the
variable at `pod install`, and a rebuild without `pod install` keeps the old ID.
An EAS build runs fresh, so it always holds the ID of that build.

The sync fails when a manifest depends on `ExpoObserveSettings` and
`expo-observe` is not autolinked.

`ExpoSQLiteConfig` holds the SQLite defines `ExpoSQLite.podspec` passes, as
macros in the podspec's order. The expo-sqlite C sources include
`ExpoSQLiteConfig/ExpoSQLiteConfig.h`:

- The default defines.
- The full-text search defines, unless `expo.sqlite.enableFTS` is `"false"`.
- The SQLCipher defines, when `expo.sqlite.useSQLCipher` is `"true"`.
  `EXPO_SQLITE_USE_SQLCIPHER` makes the expo-sqlite C sources compile the
  SQLCipher amalgamation.

Each flag of `expo.sqlite.customBuildFlags` then changes these defines, in
order. `-DNAME` sets `NAME` to `1`, and `-DNAME=VALUE` sets it to `VALUE`, a
decimal integer or a C identifier. A define that already exists keeps its
place. `-UNAME` removes `NAME`. The sync leaves out any other flag and prints a
warning, for example `-O2`, `-D NAME` or `-DNAME=1.5`. It also leaves out a
`-D` or `-U` flag for the reserved name `EXPO_SQLITE_USE_SQLCIPHER` and prints
a warning. Set `expo.sqlite.useSQLCipher` instead.

When `expo.sqlite.useSQLCipher` is `"true"`, the sync fails unless expo-sqlite
is built from source through a manifest that depends on `ExpoSQLiteConfig`,
because any other build is plain SQLite and stores the data unencrypted.

expo-sqlite's `Package.swift` declares `ios/vec.xcframework` as the binary
target of its `ExpoSQLiteVec` product. The `autolinkWhen` condition of
`ExpoSQLiteVec` in expo-sqlite's `spm.config.json` sets `equals` to
`"true"` for `expo.sqlite.withSQLiteVecExtension`. The plugin links
`ExpoSQLiteVec` only when the property is `"true"`, so Xcode then links and
embeds `vec.framework`. The change takes effect after
`setup-apple-spm.js update`, or on the second build: the build-time sync
regenerates the packages after Xcode has resolved the package graph. If the
sync does not link `ExpoSQLiteVec`, for example because expo-sqlite is
precompiled or its installed `Package.swift` does not declare the product, the
sync prints a warning instead.

This is a trade-off. A precompiled expo-sqlite cannot link `ExpoSQLiteVec`,
but when `expo.sqlite.withSQLiteVecExtension` is `"true"`, the sync only
warns. For other companions that a Podfile property gates, a precompiled
module fails the sync when the property turns the companion on and the plugin
cannot link the companion from its own XCFramework.

`ExpoLogBoxSettings` holds the defines `ExpoLogBox.podspec` sets. Each is on
when its variable is `1` or `true`, in any case:

- `enabled`: `EXPO_UNSTABLE_LOG_BOX`. It is also C macro `EXPO_UNSTABLE_LOG_BOX`,
  which `ExpoRedBoxSwap.mm` reads under CocoaPods and SwiftPM.
- `develop`: `EXPO_DEVELOP_LOG_BOX`.
- `debug`: `EXPO_DEBUG_LOG_BOX`.

`@expo/log-box` is scoped, so the plugin links it at `direct/@expo/log-box`, and
its manifest names the package `../../ExpoLogBoxSettings`.

## expo-updates build phase

When `expo-updates` is autolinked, the plugin adds the app target build phase
"Generate updates resources for expo-updates", as `EXUpdates.podspec` does.
Before the app's sources compile, the phase finds the installed `expo-updates`
and runs its `scripts/create-updates-resources-ios.sh` with
`EX_UPDATES_ALLOW_NON_PODS=1`, because there is no Pods project. It also sets
`EX_UPDATES_RESOURCES_DEST` to the app's resources folder. SwiftPM has no
copy-resources step, so the script must write `EXUpdates.bundle` into the app.
When `nativeDebug` is on, it also sets `FORCE_BUNDLING=1`, so a Debug build
embeds the resources too. React Native writes the phase at `spm add` and `spm update`,
so a change to that setting needs `spm update`.

To turn the phase off, set `"expo.updates.createUpdatesResources": "false"` in
`ios/Podfile.properties.json`. CocoaPods reads the same key. When the key is
absent, CocoaPods falls back to the Podfile global
`$expo_updates_create_updates_resources`. Run `spm update` after a change.

## @expo/log-box build phases

When `@expo/log-box` is autolinked and `EXPO_UNSTABLE_LOG_BOX` is on, the plugin
adds the app target build phase "Prepare ExpoLogBox Resources", as
`ExpoLogBox.podspec` does. In Debug builds, it copies
`dist/ExpoLogBox.bundle` into the app's resources. When the package holds
`.bundle-on-demand`, as in the Expo repository, the plugin first adds "Build
ExpoLogBox Bundle", which runs `scripts/build-bundle.mjs`. Both phases run
before the app's sources compile, on every build. They find `@expo/log-box`
through `expo` at build time, so they cannot declare the podspec's input and
output files. A change to `EXPO_UNSTABLE_LOG_BOX` needs `spm update`. Until
then, an app without `ExpoLogBox.bundle` shows the React Native red box and
logs this step.

The log-box Swift sources compile in every SwiftPM build, also when
`EXPO_UNSTABLE_LOG_BOX` is off, because a Swift `#if` cannot read the generated
constant. Only the C macro turns the red box swap on.

## Unsupported modules

A module the plugin cannot contribute aborts autolinking. Dropping it would not
fail the build — it would fail at runtime with `Cannot find native module`, far
from the cause. Each one is reported as an `error:`-prefixed block, which Xcode
surfaces as a build error, naming the fix:

- **A prebuildable product with no built artifact** — the module declares a
  product in its `spm.config.json`, so it needs no `Package.swift`; the artifact
  is simply missing. From the Expo repository root,
  `node tools/bin/expotools.js prebuild <package>` (both flavors, so omit
  `--flavor`) fixes it. This is the preferred route for a mixed-language module: the prebuild
  pipeline compiles Swift, Objective-C, and C++ targets into one XCFramework, so
  no source split is required.
- **Mixed Swift and Objective-C/C++ sources with neither manifest** — SwiftPM
  compiles the two languages in separate targets, and only the module can
  declare where its split goes. Either an `spm.config.json`
  (`packages/expo-sensors` is a worked example) or a checked-in `Package.swift`
  (`packages/expo-constants`) makes it consumable, persisted with
  `patch-package` for a module you do not own, and upstreamed so every consumer
  gets it. This mirrors what React Native's autolinker asks of community
  libraries.
- **No `ios` or `apple` source directory** — an incomplete install, or a
  non-standard layout that needs a `Package.swift` naming the real path.
- **Manifest targets whose sources are not on disk** — a checked-in
  `Package.swift` whose targets declare no `path:` and have no sources under a
  predefined source directory, so the generated targets would point at nothing.
- **Native linkage declared only in the podspec** — `s.frameworks`,
  `s.weak_frameworks` or `s.libraries`. The plugin never reads linkage out of
  Ruby: a misread link line fails in a shipped app, not here. Declare it as
  `linkerSettings` in a `Package.swift`, which the plugin mirrors verbatim, or
  ship an `spm.config.json` and prebuild the module.
- **No precompiled ExpoModulesCore** — a single project-level fault reported
  once, not per module, since every source module compiles against its interface
  tree.

One podspec finding is a warning rather than an error: linker flags set through
`OTHER_LDFLAGS` in a `pod_target_xcconfig`. The module is still emitted, because
Swift links the system frameworks and C++ runtime its sources import; if it does
fail to link, declare the missing library as `linkerSettings` in a
`Package.swift`.

To build without a module, exclude it from autolinking in the app's
`package.json` (`expo.autolinking.exclude`); its native module is then
unavailable at runtime.

Emitted modules are also scanned for CocoaPods dependencies with no SwiftPM
counterpart (`SDWebImage`, `ZXingObjC`, …). Those are a warning, not an error:
the module enters the graph and compiles until a source file reaches the missing
dependency.
