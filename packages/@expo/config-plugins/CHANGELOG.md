# Changelog

## 59.0.4

### Patch Changes

- [Android] Add the `updates.useReactNativeHttpClient` config option. It defaults to `true`, which keeps downloading updates with a client built from React Native's `OkHttpClientProvider`. Set it to `false` to download updates with a separate OkHttp client that does not inherit interceptors, certificate pinning, or other customizations installed through `OkHttpClientProvider.setOkHttpClientFactory`. ([#53414](https://github.com/expo/expo/pull/53414) by [@dustinsoftware](https://github.com/dustinsoftware))
- Updated dependencies. ([#53414](https://github.com/expo/expo/pull/53414))
  - @expo/config-types@59.0.3

## 59.0.3

### Patch Changes

- Throw `UnsupportedXcodeProjectFormatError` with conversion steps when an iOS project uses the Xcode 27.2 `project.xcproj` format, instead of reporting a missing `project.pbxproj`. ([#55739](https://github.com/expo/expo/pull/55739) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Updated dependencies. ([#51012](https://github.com/expo/expo/pull/51012))
  - @expo/plist@0.11.1

## 59.0.2

### Patch Changes

- [iOS] Require `ios.useCocoaPods: false` to enable Swift Package Manager so only new projects created with `create-expo-app` use it by default, while existing projects keep CocoaPods until they opt in. ([#55690](https://github.com/expo/expo/pull/55690) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Updated dependencies. ([#55690](https://github.com/expo/expo/pull/55690))
  - @expo/config-types@59.0.2

## 59.0.1

### Patch Changes

- `IOSConfig.SwiftPackageManager.isSwiftPMEnabled` now returns `true` unless the app config sets `"ios": { "useCocoaPods": true }`. It no longer reads `experiments.swiftPackageManager`. ([#54389](https://github.com/expo/expo/pull/54389) by [@chrfalch](https://github.com/chrfalch))
- Add `IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath` and `getSwiftPMMarkerPaths`, which find the marker that React Native writes into each Xcode project it sets up for Swift Package Manager. ([#54991](https://github.com/expo/expo/pull/54991) by [@chrfalch](https://github.com/chrfalch))
- Updated dependencies. ([#54389](https://github.com/expo/expo/pull/54389))
  - @expo/config-types@59.0.1

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Minor Changes

- Add `IOSConfig.SwiftPackageManager.isSwiftPMEnabled`, which returns whether the app config enables Swift Package Manager for iOS. ([#54761](https://github.com/expo/expo/pull/54761) by [@chrfalch](https://github.com/chrfalch))

### Patch Changes

- Preserve Android string escape sequences, empty values, and quoted whitespace when reading and rewriting XML resources. Discard NUL characters while preserving the surrounding text. ([#54140](https://github.com/expo/expo/pull/54140) by [@kitten](https://github.com/kitten))
- Fix `gradle.properties` lines that have no `=` or that continue a value with a trailing backslash. Prebuild no longer rewrites these lines into invalid properties, such as a broken `org.gradle.jvmargs`. ([#51753](https://github.com/expo/expo/pull/51753) by [@Abhishek-B-R](https://github.com/Abhishek-B-R))
- Fix `gradle.properties` lines that use `:` or whitespace to separate the key from the value, such as `key:value` or `key = value`, and lines that start with `!`. ([#53452](https://github.com/expo/expo/pull/53452) by [@alanjhughes](https://github.com/alanjhughes))
- [iOS] Fix `appendScheme` and `removeScheme` throwing when an `Info.plist` URL type has no `CFBundleURLSchemes`. ([#52088](https://github.com/expo/expo/pull/52088) by [@batuhansalkim](https://github.com/batuhansalkim))
- Warn about non-string values in `locales` JSON files. ([#47993](https://github.com/expo/expo/pull/47993) by [@soreavis](https://github.com/soreavis))
- [Android] Mark the `expo_runtime_version` string resource as `translatable="false"`, so localization tooling and Android Lint treat it as the technical identifier it is rather than user-facing copy. ([#48232](https://github.com/expo/expo/pull/48232) by [@ahmdshrif](https://github.com/ahmdshrif))
- Replace glob with tinyglobby and filesystem path checks. ([#52788](https://github.com/expo/expo/pull/52788) by [@kitten](https://github.com/kitten))
- Fix Android locale strings losing quotes and interpreting literal backslashes as escape sequences. ([#54179](https://github.com/expo/expo/pull/54179) by [@kitten](https://github.com/kitten))
- Drop the getenv dependency. ([#52932](https://github.com/expo/expo/pull/52932) by [@kitten](https://github.com/kitten))
- Do not edit `ios/Podfile` when the app uses Swift Package Manager. ([#54983](https://github.com/expo/expo/pull/54983) by [@chrfalch](https://github.com/chrfalch))
- Keep XML formatting from mutating Android string resources and adding extra escapes on repeated writes. ([#52592](https://github.com/expo/expo/pull/52592) by [@tedy69](https://github.com/tedy69))
- Updated dependencies. ([#52102](https://github.com/expo/expo/pull/52102), [#52929](https://github.com/expo/expo/pull/52929), [#54627](https://github.com/expo/expo/pull/54627), [#52831](https://github.com/expo/expo/pull/52831), [#55229](https://github.com/expo/expo/pull/55229))
  - @expo/require-utils@59.0.0
  - @expo/plist@0.11.0
  - @expo/config-types@59.0.0
  - @expo/json-file@11.3.0

## 58.0.10

### Patch Changes

- Update `xcode` to 4.0.0. ([#51986](https://github.com/expo/expo/pull/51986) by [@zoontek](https://github.com/zoontek))

## 58.0.9

### Patch Changes

- Updated dependencies. ([#51535](https://github.com/expo/expo/pull/51535))
  - @expo/require-utils@58.0.4

## 58.0.8

### Patch Changes

- Updated dependencies. ([#50536](https://github.com/expo/expo/pull/50536))
  - @expo/config-types@58.0.3

## 58.0.7

### Patch Changes

- Fix Android resource qualifiers for Hebrew, Indonesian and Yiddish locales, which Android only resolves under their legacy codes (`iw`, `in`, `ji`), and keep the `zh-rCN`, `zh-rTW` and `zh-rHK` library translations when `supportedLocales` lists `zh-Hans` or `zh-Hant`. ([`0bf5424`](https://github.com/expo/expo/commit/0bf54244ba22f2953bd6e187e39b8d7206f10eb4) by [@expo-bot](https://github.com/expo-bot))

## 58.0.6

### Patch Changes

- Warn when a package's `app.plugin.js` is missing from its `package.json:exports`, since tools that resolve the config plugin through Node can't find it. ([#51080](https://github.com/expo/expo/pull/51080) by [@huntie](https://github.com/huntie))
- Updated dependencies. ([#51076](https://github.com/expo/expo/pull/51076), [#51080](https://github.com/expo/expo/pull/51080), [#51089](https://github.com/expo/expo/pull/51089))
  - @expo/require-utils@58.0.3

## 58.0.5

### Patch Changes

- Bump `@expo/sdk-runtime-versions` to `^1.0.1`. ([#50955](https://github.com/expo/expo/pull/50955) by [@kitten](https://github.com/kitten))
- Bump `semver` to `^7.7.4`. ([#50391](https://github.com/expo/expo/pull/50391) by [@hassankhan](https://github.com/hassankhan))

## 58.0.4

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Added `updates.maxUpdatesToKeep` support for expo-updates native configuration. ([#45964](https://github.com/expo/expo/pull/45964) by [@Kudo](https://github.com/Kudo))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - @expo/config-types@58.0.2
  - @expo/json-file@11.2.1
  - @expo/plist@0.10.1
  - @expo/require-utils@58.0.2

## 58.0.3 — 2026-09-28

### 🐛 Bug fixes

- Match argument labels in `findSwiftFunctionCodeBlock` and `insertContentsInsideSwiftFunctionBlock`, which used the first function with the same name and parameter count (for example, code for `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)` was inserted into `application(_:didFinishLaunchingWithOptions:)`). ([#50672](https://github.com/expo/expo/pull/50672) by [@breken-ai](https://github.com/breken-ai))
- Replace, instead of duplicate, the generated section in files with CRLF line endings. ([#50381](https://github.com/expo/expo/pull/50381) by [@tahakocal](https://github.com/tahakocal))

## 58.0.2 — 2026-09-16

_This version does not introduce any user-facing changes._

## 58.0.1 — 2026-09-15

### 🐛 Bug fixes

- Keep accented and compatibility characters when deriving iOS project names from the app name ('Árbók' now becomes 'Arbok', not 'rbk'; 'ﬁre' becomes 'fire'). ([#49143](https://github.com/expo/expo/pull/49143) by [@vonovak](https://github.com/vonovak))
- Escape `?` and `\` in `XML.escapeAndroidString`, so values are not compiled as attribute references or escape sequences. ([#49143](https://github.com/expo/expo/pull/49143) by [@vonovak](https://github.com/vonovak))

## 58.0.0 — 2026-09-10

### 🎉 New features

- [iOS] Add `IOSConfig.DevServer.withMetroPort` to write the `RCTMetroPort` Info.plist key from the `RCT_METRO_PORT` build setting. ([#48098](https://github.com/expo/expo/pull/48098) by [@alanjhughes](https://github.com/alanjhughes))

### 🐛 Bug fixes

- Fix `getApplicationIdAsync` and `setPackageInBuildGradle` failing with the Gradle assignment syntax (`applicationId = '...'`). ([#47711](https://github.com/expo/expo/pull/47711) by [@idoyana](https://github.com/idoyana))
- [iOS] Quote and escape keys and values written to `.strings` files. ([#49605](https://github.com/expo/expo/pull/49605) by [@jakex7](https://github.com/jakex7))
- [iOS] Keep writing `locales` after one that has no `Info.plist` keys. ([#49777](https://github.com/expo/expo/pull/49777) by [@giaBaoJS](https://github.com/giaBaoJS))

### 💡 Others

- [iOS] Documented that `UIRequiresFullScreen` no longer opts an app out of resizing as of iOS 27, and noted it in the iPad multitasking warning. ([#48175](https://github.com/expo/expo/pull/48175) by [@alanjhughes](https://github.com/alanjhughes))

## 57.0.6 - 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.5 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.4 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.3 - 2026-07-07

### 🐛 Bug fixes

- Honor `ios.version` and `android.version` in `Updates.getAppVersion`, `Updates.getNativeVersion`, and the `appVersion` runtime version policy. Previously the platform-specific overrides were ignored, so projects that used only `ios.version`/`android.version` (with no top-level `version` in `app.json`) received the `package.json` fallback (or `"1.0.0"`) wherever these helpers were consumed. `Updates.getAppVersion` gains an optional `platform` argument; passing it prefers the platform-specific override, and calls without a platform keep the previous behavior. Also fixes `Updates.getNativeVersion` on Android, which previously used the iOS version for the `${version}` component. ([#47416](https://github.com/expo/expo/pull/47416) by [@tlenahan](https://github.com/tlenahan))

## 57.0.1 - 2026-06-27

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.9 - 2026-06-15

_This version does not introduce any user-facing changes._

## 56.0.8 — 2026-05-23

_This version does not introduce any user-facing changes._

## 56.0.7 — 2026-05-20

### 🎉 New features

- Support `.cjs`, `.mjs`, `.ts`, `.cts`, `.mts` extensions for config plugins ([#45989](https://github.com/expo/expo/pull/45989) by [@kitten](https://github.com/kitten))

### 🐛 Bug fixes

- Pass through better error message from `loadModuleSync` when loading/parsing config plugins fails ([#45989](https://github.com/expo/expo/pull/45989) by [@kitten](https://github.com/kitten))

### 💡 Others

- [Internal] Align config-plugin resolution support to `@expo/config` using `@expo/reqire-utils` ([#45989](https://github.com/expo/expo/pull/45989) by [@kitten](https://github.com/kitten))
- [Internal] Drop `resolve-from` for `@expo/require-utils` ([#45990](https://github.com/expo/expo/pull/45990) by [@kitten](https://github.com/kitten))

## 56.0.6 — 2026-05-19

_This version does not introduce any user-facing changes._

## 56.0.5 — 2026-05-13

### 💡 Others

- Add missing `pathPrefix`, `pathSuffix`, `mimeType`, `pathPattern`, `pathAdvancedPattern`, and `port` to intent filter types ([#45718](https://github.com/expo/expo/pull/45718) by [@kitten](https://github.com/kitten)

## 56.0.4 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-08

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Replaced `AndroidConfig.StatusBar` with `AndroidConfig.SystemBars`, which sets transparent defaults for both status and navigation bar colors. ([#44469](https://github.com/expo/expo/pull/44469) by [@zoontek](https://github.com/zoontek))

### 🎉 New features

- Add `ios.deploymentTarget` config support to set the minimum iOS version. ([#43700](https://github.com/expo/expo/pull/43700) by [@evanbacon](https://github.com/evanbacon))
- Add missing `CFBundleTypeRole` to `URLScheme` type ([#44650](https://github.com/expo/expo/pull/44650) by [@hassankhan](https://github.com/hassankhan))

### 💡 Others

- [Android] Bump `com.google.gms:google-services` Gradle plugin version to `4.4.4`. (by [@vonovak](https://github.com/vonovak)) ([#45320](https://github.com/expo/expo/pull/45320) by [@vonovak](https://github.com/vonovak))

## 55.0.8 - 2026-04-07

_This version does not introduce any user-facing changes._

## 55.0.7 - 2026-03-18

### 🎉 New features

- Added optional `codeSignIdentity` parameter to `setProvisioningProfileForPbxproj` to allow callers to specify the code signing identity instead of always using `"iPhone Distribution"`. ([#43986](https://github.com/expo/expo/pull/43986) by [@qwertey6](https://github.com/qwertey6))

## 55.0.6 — 2026-02-25

### 💡 Others

- Deprecated and turned into no-ops the `androidStatusBar.backgroundColor` and `androidStatusBar.translucent` app config properties. ([#43276](https://github.com/expo/expo/pull/43276) by [@zoontek](https://github.com/zoontek))

## 55.0.5 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.4 — 2026-02-03

_This version does not introduce any user-facing changes._

## 55.0.3 — 2026-01-26

### 💡 Others

- Drop `slash` dependency ([#42484](https://github.com/expo/expo/pull/42484) by [@kitten](https://github.com/kitten))

## 55.0.2 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

### 🐛 Bug fixes

- Add `android:maxSdkVersion="32"` to storage permissions in templates. ([#42401](https://github.com/expo/expo/pull/42401) by [@brentvatne](https://github.com/brentvatne))

## 55.0.0 — 2026-01-21

### 🎉 New features

- [iOS] Add `locales` support for `Localizable.strings`. ([#39022](https://github.com/expo/expo/pull/39022) by [@desii101](https://github.com/desii101))

### 💡 Others

- Remove `newArchEnabled` option. ([#41684](https://github.com/expo/expo/pull/41684) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Updated maps config-plugin to support `@main` as the anchor. ([#41868](https://github.com/expo/expo/pull/41868) by [@kudo](https://github.com/kudo))

## 54.0.3 - 2025-12-04

### 💡 Others

- Update to `glob@^13.0.0` ([#41079](https://github.com/expo/expo/pull/41079) by [@kitten](https://github.com/kitten))

## 54.0.2 - 2025-10-01

### 🎉 New features

- add functions for android resource name validation ([#39882](https://github.com/expo/expo/pull/39882) by [@vonovak](https://github.com/vonovak))

## 54.0.1 — 2025-09-11

_This version does not introduce any user-facing changes._

## 54.0.0 — 2025-09-10

_This version does not introduce any user-facing changes._

## 11.0.7 — 2025-09-02

_This version does not introduce any user-facing changes._

## 11.0.6 — 2025-08-31

_This version does not introduce any user-facing changes._

## 11.0.5 — 2025-08-27

_This version does not introduce any user-facing changes._

## 11.0.4 — 2025-08-25

_This version does not introduce any user-facing changes._

## 11.0.3 — 2025-08-19

_This version does not introduce any user-facing changes._

## 11.0.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 11.0.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 11.0.0 — 2025-08-13

### 🎉 New features

- Support building activities with aliases. ([#38263](https://github.com/expo/expo/pull/38263) by [@EvanBacon](https://github.com/EvanBacon))
- [Android] Support `android.predictiveBackGestureEnabled` field in app config. ([#38774](https://github.com/expo/expo/pull/38774) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Improve error handling in plugin resolver ([#38338](https://github.com/expo/expo/pull/38338) by [@hirbod](https://github.com/hirbod))

### 💡 Others

- Export `CodeMod` from `android` directory for use in package config-plugins. ([#37885](https://github.com/expo/expo/pull/37885) by [@aleqsio](https://github.com/aleqsio))
- Export `CodeGenerator` from `utils/generateCode` for use in package config-plugins. ([#38580](https://github.com/expo/expo/pull/38580) by [@kitten](https://github.com/kitten))

## 10.1.2 - 2025-07-08

### 🐛 Bug fixes

- [Android] Fix build failures when localized strings contain single quotes by wrapping string values in quotes in `strings.xml`. ([#37828](https://github.com/expo/expo/pull/37828) by [@huextrat](https://github.com/huextrat))

## 10.1.1 - 2025-07-03

_This version does not introduce any user-facing changes._

## 10.1.0 - 2025-07-01

### 🎉 New features

- Add android config plugin for app name translation. ([#37202](https://github.com/expo/expo/pull/37202) by [@aleqsio](https://github.com/aleqsio))

## 10.0.3 - 2025-06-18

### 🐛 Bug fixes

- Update to `getenv@2.0.0` to support upper case boolean environment variables ([#36688](https://github.com/expo/expo/pull/36688) by [@stephenlacy](https://github.com/stephenlacy))

### 💡 Others

- Add missing `package.json:types` and `package.json:exports` fields ([#36774](https://github.com/expo/expo/pull/36774) by [@kitten](https://github.com/kitten))
- Remove "Please" from warnings and errors ([#36862](https://github.com/expo/expo/pull/36862) by [@brentvatne](https://github.com/brentvatne))

## 10.0.2 — 2025-05-01

### 🐛 Bug fixes

- Ensure that the manifest has a valid intent filter before appending schemes. This fixes an issue where the scheme was not being added to the manifest when no `scheme` was provided in the config. ([#36541](https://github.com/expo/expo/pull/36541) by [@brentvatne](https://github.com/brentvatne))

## 10.0.1 — 2025-04-30

_This version does not introduce any user-facing changes._

## 10.0.0 — 2025-04-30

### 🛠 Breaking changes

- Remove `android.package` from the list of schemes. ([#36472](https://github.com/expo/expo/pull/36472) by [@brentvatne](https://github.com/brentvatne))

### 🎉 New features

- Expose support for `ios.scheme` and `android.scheme` in the config schema. ([#36472](https://github.com/expo/expo/pull/36472) by [@brentvatne](https://github.com/brentvatne))

## 9.1.7 — 2025-04-25

_This version does not introduce any user-facing changes._

## 9.1.6 — 2025-04-23

_This version does not introduce any user-facing changes._

## 9.1.5 — 2025-04-21

### 💡 Others

- Added some helper for codeMod to support Gradle and Swift. ([#36203](https://github.com/expo/expo/pull/36203) by [@kudo](https://github.com/kudo))

## 9.1.4 — 2025-04-14

_This version does not introduce any user-facing changes._

## 9.1.3 — 2025-04-11

_This version does not introduce any user-facing changes._

## 9.1.2 — 2025-04-09

_This version does not introduce any user-facing changes._

## 9.1.1 — 2025-04-08

### 💡 Others

- Enabled `newArchEnabled` by default. ([#35964](https://github.com/expo/expo/pull/35964) by [@kudo](https://github.com/kudo))

## 9.1.0 — 2025-04-04

### 🎉 New features

- Support for updates.useNativeDebug. ([#35468](https://github.com/expo/expo/pull/35468) by [@douglowder](https://github.com/douglowder))

### 🐛 Bug fixes

- Fix orphaned bridging header reference in prebuild. ([#33462](https://github.com/expo/expo/pull/33462) by [@EvanBacon](https://github.com/EvanBacon))
- Don't apply `react-native-maps` plugin if it's not installed and the API key is not provided. ([#33530](https://github.com/expo/expo/pull/33530) by [@tsapeta](https://github.com/tsapeta))

### 💡 Others

- Add a hint for config plugin resolution error ([#33554](https://github.com/expo/expo/pull/33554) by [@vonovak](https://github.com/vonovak))
- Only add `UISupportedInterfaceOrientations~ipad` if tablet support is also enabled. ([#32361](https://github.com/expo/expo/pull/32361) by [@EvanBacon](https://github.com/EvanBacon))
- Removed creating the bridging header from the defaults plugin and added it to the template instead. ([#33539](https://github.com/expo/expo/pull/33539) by [@tsapeta](https://github.com/tsapeta))
- Throw more descriptive error when string resource tag value is empty. ([#34212](https://github.com/expo/expo/pull/34212) by [@wschurman](https://github.com/wschurman))
- Update test snapshot for template changes. ([#35661](https://github.com/expo/expo/pull/35661) by [@kudo](https://github.com/kudo))

## 9.0.17 - 2025-03-11

### 🎉 New features

- Allow `version` to be overridden on iOS and Android. ([#33637](https://github.com/expo/expo/pull/33637) by [@Titozzz](https://github.com/Titozzz))

## 9.0.16 - 2025-02-21

_This version does not introduce any user-facing changes._

## 9.0.15 - 2025-02-06

### 💡 Others

- Added `updates.disableAntiBrickingMeasures` support. ([#34428](https://github.com/expo/expo/pull/34428) by [@kudo](https://github.com/kudo))

## 9.0.14 - 2025-01-10

_This version does not introduce any user-facing changes._

## 9.0.13 - 2025-01-08

_This version does not introduce any user-facing changes._

## 9.0.12 - 2024-12-05

### 🐛 Bug fixes

- Resolve iOS build schemes on Windows. ([#33468](https://github.com/expo/expo/pull/33468) by [@byCedric](https://github.com/byCedric))

## 9.0.10 — 2024-11-24

### 💡 Others

- Add foregroundServiceType property to Android ManifestServiceAttributes ([#33166](https://github.com/expo/expo/pull/33166) by [@micaelomota](https://github.com/micaelomota))

## 9.0.10 — 2024-11-20

### 🐛 Bug fixes

- Resolve config plugins using nested module specifiers on Windows. ([#33106](https://github.com/expo/expo/pull/33106) by [@byCedric](https://github.com/byCedric))

## 9.0.9 — 2024-11-12

### 💡 Others

- Remove `DevSettingsActivity` from template and plugin. ([#32774](https://github.com/expo/expo/pull/32774) by [@alanjhughes](https://github.com/alanjhughes))

## 9.0.8 — 2024-11-11

_This version does not introduce any user-facing changes._

## 9.0.7 — 2024-11-07

### 🐛 Bug fixes

- Remove circular import references to index files ([#32671](https://github.com/expo/expo/pull/32671) by [@wschurman](https://github.com/wschurman))
- Sync base android manifest with template. ([#32639](https://github.com/expo/expo/pull/32639) by [@wschurman](https://github.com/wschurman))

## 9.0.6 — 2024-11-05

### 🐛 Bug fixes

- Avoid using path mutations in glob patterns for Windows. ([#32617](https://github.com/expo/expo/pull/32617) by [@byCedric](https://github.com/byCedric))

## 9.0.5 — 2024-11-04

_This version does not introduce any user-facing changes._

## 9.0.4 — 2024-10-29

### 💡 Others

- Remove deprecation warning for config plugins using `main` entry point as plugin file. ([#32426](https://github.com/expo/expo/pull/32426) by [@byCedric](https://github.com/byCedric))

## 9.0.3 — 2024-10-28

### 🐛 Bug fixes

- bring back resolution from package.json main field ([#32355](https://github.com/expo/expo/pull/32355) by [@vonovak](https://github.com/vonovak))

## 9.0.2 — 2024-10-24

_This version does not introduce any user-facing changes._

## 9.0.1 — 2024-10-22

### 💡 Others

- Fixed check-package test errors. ([#32232](https://github.com/expo/expo/pull/32232) by [@kudo](https://github.com/kudo))

## 9.0.0 — 2024-10-22

### 🎉 New features

- Added `withDevelopmentTeam` to change the Apple development team id. ([#30761](https://github.com/expo/expo/pull/30761) by [@byCedric](https://github.com/byCedric))

### 🐛 Bug fixes

- fix resolution when referring to library plugin file ([#31947](https://github.com/expo/expo/pull/31947) by [@vonovak](https://github.com/vonovak))
- fix: more strict config plugin resolution ([#31569](https://github.com/expo/expo/pull/31569) by [@vonovak](https://github.com/vonovak))

### 💡 Others

- improve invalid config error message ([#31936](https://github.com/expo/expo/pull/31936) by [@vonovak](https://github.com/vonovak))
- Upgrade `glob@7` to `glob@10`. ([#29894](https://github.com/expo/expo/pull/29894) by [@byCedric](https://github.com/byCedric))
- Deprecated the Android style method `getAppThemeLightNoActionBarGroup` and replaced it with `getAppThemeGroup`, which does not override the parent theme if its parent theme changes. ([#30797](https://github.com/expo/expo/pull/30797) by [@zoontek](https://github.com/zoontek))
- Updated snapshots with iOS deployment target set to 15.1. ([#30840](https://github.com/expo/expo/pull/30840) by [@tsapeta](https://github.com/tsapeta))

## 8.0.9 - 2024-09-24

### 🎉 New features

- Add `updates.useEmbeddedUpdate` key ([#31608](https://github.com/expo/expo/pull/31608) by [@brentvatne](https://github.com/brentvatne))

## 8.0.8 - 2024-07-11

### 🐛 Bug fixes

- On `Android`, Build settings related to gradle.properties will now be **merged** (_and deduped_) if they are `Arrays` instead of overwritten. For now the only array value is `extraMavenRepos`. This allows library plugins to use `extraMavenRepos` even if they are not the last plugin called. ([#30269](https://github.com/expo/expo/pull/30269) by [@Titozzz](https://github.com/Titozzz))

## 8.0.7 - 2024-07-03

_This version does not introduce any user-facing changes._

## 8.0.6 - 2024-06-27

### 🐛 Bug fixes

- On `Android`, fix setting `translucent` on the status bar. ([#29803](https://github.com/expo/expo/pull/29803) by [@alanjhughes](https://github.com/alanjhughes))

## 8.0.5 - 2024-06-05

### 🐛 Bug fixes

- Improved android manifest queries, making package optional and changing provider to array ([#29418](https://github.com/expo/expo/pull/29418) by [@Titozzz](https://github.com/Titozzz))

## 8.0.4 — 2024-05-01

### 🐛 Bug fixes

- Package names using kotlin keywords like `is`, `in`, `fun` etc work. ([#27458](https://github.com/expo/expo/pull/27458) by [@pvinis](https://github.com/pvinis))

## 8.0.3 — 2024-04-25

### 🐛 Bug fixes

- Fix absolute path included in `.pbxproj` by the privacy info plugin. ([#28449](https://github.com/expo/expo/pull/28449) by [@aleqsio](https://github.com/aleqsio))

## 8.0.2 — 2024-04-24

### 🎉 New features

- Add `withPodfile` config plugin to replace `withDangerousMods` for Podfile actions. ([#27209](https://github.com/expo/expo/pull/27209) by [@bycedric](https://github.com/byCedric)))

## 8.0.1 — 2024-04-22

### 💡 Others

- Remove warning when using fingerprint. ([#28329](https://github.com/expo/expo/pull/28329) by [@wschurman](https://github.com/wschurman))

## 8.0.0 — 2024-04-18

### 💡 Others

- Update fingerprintExperimental -> fingerprint runtime version policy. ([#28220](https://github.com/expo/expo/pull/28220) by [@wschurman](https://github.com/wschurman))

## 8.0.0-beta.0 — 2024-04-17

### 🎉 New features

- Add privacy info config plugin. ([#28005](https://github.com/expo/expo/pull/28005) by [@aleqsio](https://github.com/aleqsio))

### 🐛 Bug fixes

- Fix xcprivacy being added to build sources instead of resources. ([#28223](https://github.com/expo/expo/pull/28223) by [@aleqsio](https://github.com/aleqsio))
- Fix filepath and make the plugin merge new and existing privacy info. ([#28082](https://github.com/expo/expo/pull/28082) by [@aleqsio](https://github.com/aleqsio))

### 💡 Others

- Remove classic updates SDK version and release channel. ([#26061](https://github.com/expo/expo/pull/26061), [#26065](https://github.com/expo/expo/pull/26065) by [@wschurman](https://github.com/wschurman))
- [expo-updates] Remove unused methods. ([#26810](https://github.com/expo/expo/pull/26810) by [@wschurman](https://github.com/wschurman))
- [expo-updates] Fix fingerprint runtime version policy. ([#26901](https://github.com/expo/expo/pull/26901) by [@wschurman](https://github.com/wschurman))
- Add expo-updates cli runtimeversion:resolve command. ([#27263](https://github.com/expo/expo/pull/27263) by [@wschurman](https://github.com/wschurman))
- Migrated dependency from `@react-native/normalize-color` to `@react-native/normalize-colors`. ([#27736](https://github.com/expo/expo/pull/27736) by [@kudo](https://github.com/kudo))

### 📚 3rd party library updates

- update semver from 7.5.3 to 7.5.4. ([#26876](https://github.com/expo/expo/pull/26876) by [@GaelCO](https://github.com/GaelCO))

## 7.8.4 - 2024-01-18

### 💡 Others

- Added a `finalized` mod that will run after all the other mods. ([#26413](https://github.com/expo/expo/pull/26413) by [@kudo](https://github.com/kudo))

## 7.8.3 - 2024-01-05

_This version does not introduce any user-facing changes._

## 7.8.2 - 2023-12-19

### 🐛 Bug fixes

- Add missing `slugify` dependency. ([#26019](https://github.com/expo/expo/pull/26019) by [@byCedric](https://github.com/byCedric))

## 7.8.1 — 2023-12-15

### 🐛 Bug fixes

- Fixed bug on mergeContents when tags have the same prefix. ([#25972](https://github.com/expo/expo/pull/25972) by [@alfonsocj](https://github.com/alfonsocj))
- Separate out runtime version setting method for eas-cli. ([#25874](https://github.com/expo/expo/pull/25874) by [@wschurman](https://github.com/wschurman))

## 7.8.0 — 2023-12-12

### 🎉 New features

- Added support for React Native 0.73.0. ([#24971](https://github.com/expo/expo/pull/24971), [#25453](https://github.com/expo/expo/pull/25453) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- `ios.bundleIdentifier` will now only be set on the main `.pbxproj` file, using the serial `withXcodeProject` modifier. ([#25490](https://github.com/expo/expo/pull/25490) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Replace `@expo/babel-preset-cli` with `expo-module-scripts`. ([#25417](https://github.com/expo/expo/pull/25417) by [@byCedric](https://github.com/byCedric))

## 7.7.0 — 2023-11-14

### 🐛 Bug fixes

- Only modify quoted or prefixed android package names. ([#24559](https://github.com/expo/expo/pull/24559) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Update tests. ([#25211](https://github.com/expo/expo/pull/25211) by [@EvanBacon](https://github.com/EvanBacon))

## 7.6.0 — 2023-10-17

### 💡 Others

- Added a new type `ManifestQuery` to model the top-level `<queries>` tag in the App Manifest. ([#24619](https://github.com/expo/expo/pull/24619) by [@alanjhughes](https://github.com/alanjhughes))

## 7.5.0 — 2023-09-15

### 🛠 Breaking changes

- Replace `getRuntimeVersion` / `getRuntimeVersionNullable` with `getRuntimeVersionAsync` / `getRuntimeVersionNullableAsync`. ([#24126](https://github.com/expo/expo/pull/24126) by [@mccraveiro](https://github.com/mccraveiro))

### 🎉 New features

- Add fingerprintExperimental runtime version policy. ([#24126](https://github.com/expo/expo/pull/24126) by [@mccraveiro](https://github.com/mccraveiro))

### 🐛 Bug fixes

- [iOS] Fix DeviceFamily.ts to work for Apple TV. ([#24411](https://github.com/expo/expo/pull/24411) by [@douglowder](https://github.com/douglowder))

## 7.4.0 — 2023-09-04

### 🛠 Breaking changes

- Remove classic updates. ([#24066](https://github.com/expo/expo/pull/24066) by [@wschurman](https://github.com/wschurman))

## 7.3.1 — 2023-08-02

### 💡 Others

- Update tests with latest fixtures. ([#23763](https://github.com/expo/expo/pull/23763) by [@EvanBacon](https://github.com/EvanBacon))

## 7.3.0 — 2023-07-28

_This version does not introduce any user-facing changes._

## 7.2.4 - 2023-06-30

### 🎉 New features

- Add existing native files ignore option for entitlements evaluation. ([#23165](https://github.com/expo/expo/pull/23165) by [@byCedric](https://github.com/byCedric))

## 7.2.3 - 2023-06-29

_This version does not introduce any user-facing changes._

## 7.2.2 — 2023-06-27

### 💡 Others

- Upgrade `semver` lib. ([#23113](https://github.com/expo/expo/pull/23113) by [@felipemillhouse](https://github.com/felipemillhouse))

## 7.2.1 — 2023-06-24

### 🐛 Bug fixes

- Removed the deprecated `withPackageManifest` plugin to fix build warning on Android. ([#23056](https://github.com/expo/expo/pull/23056) by [@kudo](https://github.com/kudo))

## 7.2.0 — 2023-06-21

### 💡 Others

- Update `xml2js` version. ([#22872](https://github.com/expo/expo/pull/22872) by [@EvanBacon](https://github.com/EvanBacon))

## 7.1.0 — 2023-06-13

### 🎉 New features

- Enable `CADisableMinimumFrameDurationOnPhone` by default. ([#22751](https://github.com/expo/expo/pull/22751) by [@EvanBacon](https://github.com/EvanBacon))
- Added support for React Native 0.72. ([#22588](https://github.com/expo/expo/pull/22588) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Update `Target.findApplicationTargetWithDependenciesAsync` to mark framework targets as non-signable. ([#22454](https://github.com/expo/expo/pull/22454) by [@dsokal](https://github.com/dsokal))

### 💡 Others

- Update snapshots. ([#22748](https://github.com/expo/expo/pull/22748) by [@EvanBacon](https://github.com/EvanBacon))
- Update snapshots. ([#23043](https://github.com/expo/expo/pull/23043) by [@alanjhughes](https://github.com/alanjhughes))

## 7.0.0 — 2023-05-08

### 🛠 Breaking changes

- Add support for config.updates.useClassicUpdates defaulting behavior. ([#22169](https://github.com/expo/expo/pull/22169) by [@wschurman](https://github.com/wschurman))

### 🐛 Bug fixes

- Add missing updates.checkAutomatically values. ([#22119](https://github.com/expo/expo/pull/22119) by [@douglowder](https://github.com/douglowder))
- Default to `['dangerous']` sorting on arbitrary platforms. ([#22224](https://github.com/expo/expo/pull/22224) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Make platform types more abstract. ([#22209](https://github.com/expo/expo/pull/22209) by [@EvanBacon](https://github.com/EvanBacon))
- Update snapshots. ([#21643](https://github.com/expo/expo/pull/21643) by [@EvanBacon](https://github.com/EvanBacon))
- Update tests. ([#21396](https://github.com/expo/expo/pull/21396) by [@EvanBacon](https://github.com/EvanBacon))
- Update tests to use latest Expo template. ([#21339](https://github.com/expo/expo/pull/21339) by [@EvanBacon](https://github.com/EvanBacon))
- Update snapshots. ([#22032](https://github.com/expo/expo/pull/22032) by [@EvanBacon](https://github.com/EvanBacon))

## 6.0.0 — 2023-02-03

### 🛠 Breaking changes

- Removed support for deprecated `expo.ios.config.googleSignIn.reservedClientId` in favor of `expo.ios.googleServicesFile`. ([#20376](https://github.com/expo/expo/pull/20376) by [@EvanBacon](https://github.com/EvanBacon))
- Renamed `IOSConfig.Google.getGoogleSignInReservedClientId` to `IOSConfig.Google.getGoogleSignInReversedClientId`. ([#20376](https://github.com/expo/expo/pull/20376) by [@EvanBacon](https://github.com/EvanBacon))
- Renamed `IOSConfig.Google.setGoogleSignInReservedClientId` to `IOSConfig.Google.setGoogleSignInReversedClientId`. ([#20376](https://github.com/expo/expo/pull/20376) by [@EvanBacon](https://github.com/EvanBacon))
- Removed deprecated facebook types and plugins. ([#21018](https://github.com/expo/expo/pull/21018) by [@byCedric](https://github.com/expo/expo/pull/21018))

### 🎉 New features

- Switch default JS engine to Hermes. ([#21001](https://github.com/expo/expo/pull/21001) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Added support for React Native 0.71.x. ([#20799](https://github.com/expo/expo/pull/20799) [#20832](https://github.com/expo/expo/pull/20832) by [@kudo](https://github.com/kudo))

### 💡 Others

- Bump `@expo/json-file`, `@expo/plist`. ([#20720](https://github.com/expo/expo/pull/20720) by [@EvanBacon](https://github.com/EvanBacon))

### ⚠️ Notices

- Deprecate `expo.jsEngine` in **android/gradle.properties** and use `hermesEnabled` instead. (([#21067](https://github.com/expo/expo/pull/21067) by [@kudo](https://github.com/kudo))
