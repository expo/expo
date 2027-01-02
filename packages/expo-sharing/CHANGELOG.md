# Changelog

## 59.0.5

### Patch Changes

- Updated dependencies. ([#56147](https://github.com/expo/expo/pull/56147))
  - @expo/config-plugins@59.0.5

## 59.0.4

### Patch Changes

- Updated dependencies. ([#53414](https://github.com/expo/expo/pull/53414))
  - @expo/config-plugins@59.0.4
  - @expo/config-types@59.0.3

## 59.0.3

### Patch Changes

- [Android] Return both the text and the attachment when an app shares one item with `EXTRA_TEXT` and `EXTRA_STREAM`. Text shared with a MIME type other than `text/plain` is no longer dropped, and neither is styled text (for example from `ShareCompat.IntentBuilder.setHtmlText()`). URL captions attached to a stream do not fetch metadata or prevent the attachment from resolving. ([#51646](https://github.com/expo/expo/pull/51646) by [@juliusmarminge](https://github.com/juliusmarminge))
- Updated dependencies. ([#55739](https://github.com/expo/expo/pull/55739), [#51012](https://github.com/expo/expo/pull/51012))
  - @expo/config-plugins@59.0.3
  - @expo/plist@0.11.1

## 59.0.2

### Patch Changes

- Updated dependencies. ([#55690](https://github.com/expo/expo/pull/55690))
  - @expo/config-plugins@59.0.2
  - @expo/config-types@59.0.2

## 59.0.1

### Patch Changes

- Updated dependencies. ([#54389](https://github.com/expo/expo/pull/54389), [#54991](https://github.com/expo/expo/pull/54991))
  - @expo/config-plugins@59.0.1
  - @expo/config-types@59.0.1

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Add a checked-in Package.swift so that the Expo SwiftPM plugin builds the module directly from it. ([#54302](https://github.com/expo/expo/pull/54302) by [@chrfalch](https://github.com/chrfalch))
- [iOS] Check string prefixes with `hasPrefix(_:)`, which does not compile a regular expression when `RegexBuilder` is loaded. ([#55174](https://github.com/expo/expo/pull/55174) by [@jakex7](https://github.com/jakex7))
- [Android] Migrate to the Expo Modules API 2.0. ([#53854](https://github.com/expo/expo/pull/53854) by [@barthap](https://github.com/barthap))
- [iOS] Fix a crash on iPad when `shareAsync()` is called while an earlier share sheet is still on screen. ([#54075](https://github.com/expo/expo/pull/54075) by [@beqramo](https://github.com/beqramo))
- [iOS] Fix Xcode 27 refusing to open the project when another extension target, such as the `expo-widgets` target, also has an `Info.plist`. ([#53205](https://github.com/expo/expo/pull/53205) by [@behenate](https://github.com/behenate))
- Store files shared into the app in a unique directory for each file, with a safe file name. Files with the same name no longer replace each other. `clearSharedPayloads()` now deletes these files, and files older than 24 hours are deleted when new shared files are processed. On iOS, the files are now in the app group's `Library/Caches/expo-sharing` directory. `useIncomingShare()` now also clears its returned payloads when you call `clearSharedPayloads()`. ([#51839](https://github.com/expo/expo/pull/51839) by [@behenate](https://github.com/behenate))
- Updated dependencies. ([#54140](https://github.com/expo/expo/pull/54140), [#51753](https://github.com/expo/expo/pull/51753), [#53452](https://github.com/expo/expo/pull/53452), [#52088](https://github.com/expo/expo/pull/52088), [#47993](https://github.com/expo/expo/pull/47993), [#48232](https://github.com/expo/expo/pull/48232), [#54761](https://github.com/expo/expo/pull/54761), [#52788](https://github.com/expo/expo/pull/52788), [#52929](https://github.com/expo/expo/pull/52929), [#54627](https://github.com/expo/expo/pull/54627), [#54179](https://github.com/expo/expo/pull/54179), [#52932](https://github.com/expo/expo/pull/52932), [#55229](https://github.com/expo/expo/pull/55229), [#54983](https://github.com/expo/expo/pull/54983), [#52592](https://github.com/expo/expo/pull/52592))
  - @expo/config-plugins@59.0.0
  - @expo/plist@0.11.0
  - @expo/config-types@59.0.0

## 58.0.20

### Patch Changes

- Updated dependencies. ([#51986](https://github.com/expo/expo/pull/51986))
  - @expo/config-plugins@58.0.10

## 58.0.19

### Patch Changes

- [Android] Classify `text/*` attachments that reach the URI parser as `file` instead of `text`, since their value is a content URI. This covers multi-file shares and single-file shares whose intent MIME type is not `text/plain`. Resolved `contentType` is unchanged. ([#51648](https://github.com/expo/expo/pull/51648) by [@juliusmarminge](https://github.com/juliusmarminge))

## 58.0.18

### Patch Changes

- Updated dependencies.
  - @expo/config-plugins@58.0.9

## 58.0.17

### Patch Changes

- Updated dependencies. ([#50536](https://github.com/expo/expo/pull/50536))
  - @expo/config-types@58.0.3
  - @expo/config-plugins@58.0.8

## 58.0.16

### Patch Changes

- Updated dependencies. ([`0bf5424`](https://github.com/expo/expo/commit/0bf54244ba22f2953bd6e187e39b8d7206f10eb4))
  - @expo/config-plugins@58.0.7

## 58.0.15

### Patch Changes

- Updated dependencies. ([#51080](https://github.com/expo/expo/pull/51080))
  - @expo/config-plugins@58.0.6

## 58.0.14

### Patch Changes

- Updated dependencies. ([#50955](https://github.com/expo/expo/pull/50955), [#50391](https://github.com/expo/expo/pull/50391))
  - @expo/config-plugins@58.0.5

## 58.0.13

### Patch Changes

- Bump precompiled artifacts due to ABI breakage in expo-modules-jsi@58.0.6. ([#50881](https://github.com/expo/expo/pull/50881) by [@kitten](https://github.com/kitten))

## 58.0.12

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762), [#45964](https://github.com/expo/expo/pull/45964))
  - @expo/config-plugins@58.0.4
  - @expo/config-types@58.0.2
  - @expo/plist@0.10.1

## 58.0.11 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.10 — 2026-09-25

_This version does not introduce any user-facing changes._

## 58.0.9 — 2026-09-23

_This version does not introduce any user-facing changes._

## 58.0.8 — 2026-09-22

### 🐛 Bug fixes

- [iOS] Anchored the share sheet on every regular-width display, not only iPad, so it presents correctly on iPhone Duo. ([#50437](https://github.com/expo/expo/pull/50437) by [@alanjhughes](https://github.com/alanjhughes))

## 58.0.7 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.6 — 2026-09-16

_This version does not introduce any user-facing changes._

## 58.0.5 — 2026-09-16

_This version does not introduce any user-facing changes._

## 58.0.4 — 2026-09-15

_This version does not introduce any user-facing changes._

## 58.0.3 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.2 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.1 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.0 — 2026-09-10

### 🐛 Bug fixes

- [iOS] Respect the declared `UTI`/`mimeType` when sharing. ([#48052](https://github.com/expo/expo/pull/48052) by [@behenate](https://github.com/behenate))

## 57.0.8 - 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.7 - 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.6 - 2026-07-17

_This version does not introduce any user-facing changes._

## 57.0.5 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.4 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.3 - 2026-07-07

_This version does not introduce any user-facing changes._

## 57.0.2 - 2026-07-03

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-06-27

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.18 - 2026-06-15

_This version does not introduce any user-facing changes._

## 56.0.17 - 2026-06-10

_This version does not introduce any user-facing changes._

## 56.0.16 - 2026-06-05

_This version does not introduce any user-facing changes._

## 56.0.15 - 2026-05-29

_This version does not introduce any user-facing changes._

## 56.0.14 — 2026-05-26

_This version does not introduce any user-facing changes._

## 56.0.13 — 2026-05-23

_This version does not introduce any user-facing changes._

## 56.0.12 — 2026-05-21

### 🐛 Bug fixes

- Fix an ES module import error in the typed config plugin. ([#46089](https://github.com/expo/expo/pull/46089) by [@zoontek](https://github.com/zoontek))

## 56.0.11 — 2026-05-20

_This version does not introduce any user-facing changes._

## 56.0.10 — 2026-05-19

_This version does not introduce any user-facing changes._

## 56.0.9 — 2026-05-15

_This version does not introduce any user-facing changes._

## 56.0.8 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.7 — 2026-05-13

### 🐛 Bug fixes

- [iOS] Fix `shareAsync` promise leaking when the user picks an activity and then cancels its follow-up dialog (e.g. taps Print, then cancels the print dialog). The completion handler now resolves unconditionally on dismissal. ([@Elehiggle](https://github.com/Elehiggle))

## 56.0.6 — 2026-05-11

_This version does not introduce any user-facing changes._

## 56.0.5 — 2026-05-08

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-07

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

### 🎉 New features

- Expose a typed config plugin function ([#44098](https://github.com/expo/expo/pull/44098) by [@zoontek](https://github.com/zoontek))

## 55.0.18 - 2026-04-09

_This version does not introduce any user-facing changes._

## 55.0.17 - 2026-04-07

_This version does not introduce any user-facing changes._

## 55.0.16 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.15 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.14 - 2026-03-19

_This version does not introduce any user-facing changes._

## 55.0.13 - 2026-03-18

_This version does not introduce any user-facing changes._

## 55.0.12 - 2026-03-17

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-02-26

_This version does not introduce any user-facing changes._

## 55.0.10 — 2026-02-25

_This version does not introduce any user-facing changes._

## 55.0.9 — 2026-02-20

_This version does not introduce any user-facing changes._

## 55.0.8 — 2026-02-20

_This version does not introduce any user-facing changes._

## 55.0.7 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.6 — 2026-02-08

_This version does not introduce any user-facing changes._

## 55.0.5 — 2026-02-03

### 🐛 Bug fixes

- Fix the share into extension being enabled by default. ([#42661](https://github.com/expo/expo/pull/42661) by [@behenate](https://github.com/behenate))
- [plugin] Fix the entitlements shape in eas config. ([#42663](https://github.com/expo/expo/pull/42663) by [@behenate](https://github.com/behenate))

## 55.0.4 — 2026-01-27

_This version does not introduce any user-facing changes._

## 55.0.3 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-23

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

### 🎉 New features

- Add `getSharedPayloads`, `getResolvedSharedPayloadsAsync`, `cleanSharedPayloads` functions and `useIncomingShare` hook for receiving data shared from other apps. ([#42284](https://github.com/expo/expo/pull/42284) by [@behenate](https://github.com/behenate))
- Add config plugin for receiving data from other apps. ([#42242](https://github.com/expo/expo/pull/42242) by [@behenate](https://github.com/behenate))

### 💡 Others

- [Android] Removed unused `androidx.legacy:legacy-support-v4` dependency. ([#39757](https://github.com/expo/expo/pull/39757) by [@lukmccall](https://github.com/lukmccall))

## 14.0.8 - 2025-12-05

_This version does not introduce any user-facing changes._

## 14.0.7 — 2025-09-10

### 💡 Others

- Extracted the read permission check from `FileSystemUtilities` ([#39210](https://github.com/expo/expo/pull/39210) by [@kosmydel](https://github.com/kosmydel))

## 14.0.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 14.0.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 14.0.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 14.0.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 14.0.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 14.0.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 14.0.0 — 2025-08-13

_This version does not introduce any user-facing changes._

## 13.1.5 — 2025-04-30

_This version does not introduce any user-facing changes._

## 13.1.4 — 2025-04-25

_This version does not introduce any user-facing changes._

## 13.1.3 — 2025-04-14

_This version does not introduce any user-facing changes._

## 13.1.2 — 2025-04-09

_This version does not introduce any user-facing changes._

## 13.1.1 — 2025-04-08

_This version does not introduce any user-facing changes._

## 13.1.0 — 2025-04-04

### 🎉 New features

- [iOS] Add optional anchor point to expo-sharing for iPad ([#35364](https://github.com/expo/expo/pull/35364) by [@Kilian](https://github.com/Kilian))

### 💡 Others

- [Android] Started using expo modules gradle plugin. ([#34176](https://github.com/expo/expo/pull/34176) by [@lukmccall](https://github.com/lukmccall))
- [apple] Migrate remaining `expo-module.config.json` to unified platform syntax. ([#34445](https://github.com/expo/expo/pull/34445) by [@reichhartd](https://github.com/reichhartd))
- [iOS] Fix warnings which will become errors in Swift 6. ([#35288](https://github.com/expo/expo/pull/35288) by [@behenate](https://github.com/behenate))

## 13.0.1 - 2025-01-10

_This version does not introduce any user-facing changes._

## 13.0.0 — 2024-10-22

### 🛠 Breaking changes

- Bumped iOS deployment target to 15.1. ([#30840](https://github.com/expo/expo/pull/30840) by [@tsapeta](https://github.com/tsapeta))

## 12.0.1 — 2024-04-23

_This version does not introduce any user-facing changes._

## 12.0.0 — 2024-04-18

### 💡 Others

- drop unused web `name` property. ([#27437](https://github.com/expo/expo/pull/27437) by [@EvanBacon](https://github.com/EvanBacon))
- Removed deprecated backward compatible Gradle settings. ([#28083](https://github.com/expo/expo/pull/28083) by [@kudo](https://github.com/kudo))

## 11.10.0 — 2023-12-12

### 💡 Others

- [iOS] Replace legacy `FileSystem` interfaces usage with core `FileSystemUtilities`. ([#25495](https://github.com/expo/expo/pull/25495) by [@alanhughes](https://github.com/alanjhughes))

## 11.9.0 — 2023-11-14

### 🛠 Breaking changes

- Bumped iOS deployment target to 13.4. ([#25063](https://github.com/expo/expo/pull/25063) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- On `Android` bump `compileSdkVersion` and `targetSdkVersion` to `34`. ([#24708](https://github.com/expo/expo/pull/24708) by [@alanjhughes](https://github.com/alanjhughes))

## 11.8.0 — 2023-10-17

### 🛠 Breaking changes

- Dropped support for Android SDK 21 and 22. ([#24201](https://github.com/expo/expo/pull/24201) by [@behenate](https://github.com/behenate))

## 11.7.0 — 2023-09-04

### 🎉 New features

- Added support for React Native 0.73. ([#24018](https://github.com/expo/expo/pull/24018) by [@kudo](https://github.com/kudo))

## 11.6.0 — 2023-08-02

_This version does not introduce any user-facing changes._

## 11.5.0 — 2023-06-21

### 🐛 Bug fixes

- Fixed Android build warnings for Gradle version 8. ([#22537](https://github.com/expo/expo/pull/22537), [#22609](https://github.com/expo/expo/pull/22609) by [@kudo](https://github.com/kudo))

## 11.4.0 — 2023-05-08

_This version does not introduce any user-facing changes._

## 11.3.2 — 2023-04-20

### 🐛 Bug fixes

- On iOS, fix crash when share menu is presented on iPad. ([#22193](https://github.com/expo/expo/pull/22193) by [@alanjhughes](https://github.com/alanjhughes))

## 11.3.1 — 2023-04-14

### 🐛 Bug fixes

- On iOS, fixed an issue where file permissions were not checked correctly. ([#22112](https://github.com/expo/expo/pull/22112) by [@alanjhughes](https://github.com/alanjhughes))

## 11.3.0 — 2023-04-12

### 🎉 New features

- On iOS, switched from using `UIDocumentInteractionController` to `UIActivityViewController` which provides more features. ([#22012](https://github.com/expo/expo/pull/22012) by [@alanjhughes](https://github.com/alanjhughes))

## 11.2.1 — 2023-02-09

_This version does not introduce any user-facing changes._

## 11.2.0 — 2023-02-03

### 💡 Others

- On Android bump `compileSdkVersion` and `targetSdkVersion` to `33`. ([#20721](https://github.com/expo/expo/pull/20721) by [@lukmccall](https://github.com/lukmccall))

## 11.1.0 — 2022-12-30

### 🎉 New features

- Migrated module to Expo Modules API. ([#20112](https://github.com/expo/expo/pull/20112) and ([#20969](https://github.com/expo/expo/pull/20969) by [@alanhughes](https://github.com/alanjhughes))

## 11.0.1 — 2022-10-27

### 🐛 Bug fixes

- On iOS, dismiss share sheet after sharing to an app is canceled, so the file doesn't fail to attach when trying to share again ([#19656](https://github.com/expo/expo/pull/19656) by [@keith-kurak](https://github.com/keith-kurak))
- Fixed `shareAsync` not resolving on Android. ([#21432](https://github.com/expo/expo/pull/21432) by [@alanhughes](https://github.com/alanjhughes))

## 11.0.0 — 2022-10-25

### 🛠 Breaking changes

- Bumped iOS deployment target to 13.0 and deprecated support for iOS 12. ([#18873](https://github.com/expo/expo/pull/18873) by [@tsapeta](https://github.com/tsapeta))

## 10.3.0 — 2022-07-07

### 🛠 Breaking changes

- Changed the return type of the `shareAsync` function. The promise now resolves to `void` instead of an empty object. ([#18019](https://github.com/expo/expo/pull/18019) by [@barthap](https://github.com/barthap))

## 10.2.0 — 2022-04-18

### ⚠️ Notices

- On Android bump `compileSdkVersion` to `31`, `targetSdkVersion` to `31` and `Java` version to `11`. ([#16941](https://github.com/expo/expo/pull/16941) by [@bbarthec](https://github.com/bbarthec))

## 10.1.1 - 2022-02-01

### 🐛 Bug fixes

- Fix `Plugin with id 'maven' not found` build error from Android Gradle 7. ([#16080](https://github.com/expo/expo/pull/16080) by [@kudo](https://github.com/kudo))

## 10.1.0 — 2021-12-03

_This version does not introduce any user-facing changes._

## 10.0.1 — 2021-10-01

_This version does not introduce any user-facing changes._

## 10.0.0 — 2021-09-28

### 🛠 Breaking changes

- Dropped support for iOS 11.0 ([#14383](https://github.com/expo/expo/pull/14383) by [@cruzach](https://github.com/cruzach))

### 🐛 Bug fixes

- Fix building errors from use_frameworks! in Podfile. ([#14523](https://github.com/expo/expo/pull/14523) by [@kudo](https://github.com/kudo))

### 💡 Others

- Migrated from `@unimodules/core` to `expo-modules-core`. ([#13757](https://github.com/expo/expo/pull/13757) by [@tsapeta](https://github.com/tsapeta))
- Rewrote Android part from Java to Kotlin ([#14010](https://github.com/expo/expo/pull/14010) by [@m1st4ke](https://github.com/m1st4ke))
- Migrated from `AsyncTask` to Kotlin coroutines. ([#14029](https://github.com/expo/expo/pull/14029) by [@m1st4ke](https://github.com/m1st4ke))

## 9.2.0 — 2021-06-16

### 🐛 Bug fixes

- Enable kotlin in all modules. ([#12716](https://github.com/expo/expo/pull/12716) by [@wschurman](https://github.com/wschurman))

### 💡 Others

- Migrated from `unimodules-file-system-interface` to `expo-modules-core`.
- Build Android code using Java 8 to fix Android instrumented test build error. ([#12939](https://github.com/expo/expo/pull/12939) by [@kudo](https://github.com/kudo))

## 9.1.2 — 2021-04-13

_This version does not introduce any user-facing changes._

## 9.1.1 — 2021-04-01

_This version does not introduce any user-facing changes._

## 9.1.0 — 2021-03-10

### 🎉 New features

- Updated Android build configuration to target Android 11 (added support for Android SDK 30). ([#11647](https://github.com/expo/expo/pull/11647) by [@bbarthec](https://github.com/bbarthec))

## 9.0.0 — 2021-01-15

### 🛠 Breaking changes

- Dropped support for iOS 10.0 ([#11344](https://github.com/expo/expo/pull/11344) by [@tsapeta](https://github.com/tsapeta))

## 8.5.0 — 2020-11-17

### 🐛 Bug fixes

- Removed use of `org.unimodules.core.InvalidArgumentException` in favor of its coded version, `org.unimodules.core.errors.InvalidArgumentException`. ([#9961](https://github.com/expo/expo/pull/9961) by [@sjchmiela](https://github.com/sjchmiela))

## 8.4.0 — 2020-08-18

_This version does not introduce any user-facing changes._

## 8.3.0 — 2020-07-27

### 🐛 Bug fixes

- Fixed sharing external URIs on Android. ([#9223](https://github.com/expo/expo/pull/9223) by [@barthap](https://github.com/barthap))

## 8.2.1 — 2020-05-29

_This version does not introduce any user-facing changes._

## 8.2.0 — 2020-05-27

_This version does not introduce any user-facing changes._
