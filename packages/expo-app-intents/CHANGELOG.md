# Changelog

## 0.6.7

### Patch Changes

- Updated dependencies. ([#56173](https://github.com/expo/expo/pull/56173), [#55942](https://github.com/expo/expo/pull/55942), [#55894](https://github.com/expo/expo/pull/55894), [#55851](https://github.com/expo/expo/pull/55851))
  - @expo/ui@59.0.7

## 0.6.6

### Patch Changes

- Updated dependencies. ([#55912](https://github.com/expo/expo/pull/55912))
  - @expo/ui@59.0.6

## 0.6.5

### Patch Changes

- Updated dependencies. ([#55837](https://github.com/expo/expo/pull/55837))
  - @expo/ui@59.0.5

## 0.6.4

### Patch Changes

- Updated dependencies. ([#55753](https://github.com/expo/expo/pull/55753), [#55719](https://github.com/expo/expo/pull/55719))
  - @expo/ui@59.0.4

## 0.6.3

### Patch Changes

- Updated dependencies. ([#55622](https://github.com/expo/expo/pull/55622), [#54488](https://github.com/expo/expo/pull/54488), [#55388](https://github.com/expo/expo/pull/55388), [#55620](https://github.com/expo/expo/pull/55620))
  - @expo/ui@59.0.3

## 0.6.2

### Patch Changes

- Updated dependencies. ([#55410](https://github.com/expo/expo/pull/55410), [#55515](https://github.com/expo/expo/pull/55515), [#55589](https://github.com/expo/expo/pull/55589), [#55492](https://github.com/expo/expo/pull/55492), [#55499](https://github.com/expo/expo/pull/55499), [#55439](https://github.com/expo/expo/pull/55439), [#55614](https://github.com/expo/expo/pull/55614), [#55536](https://github.com/expo/expo/pull/55536), [#55538](https://github.com/expo/expo/pull/55538), [#55514](https://github.com/expo/expo/pull/55514))
  - @expo/ui@59.0.2

## 0.6.1

### Patch Changes

- Updated dependencies. ([#54522](https://github.com/expo/expo/pull/54522), [#54523](https://github.com/expo/expo/pull/54523), [#55360](https://github.com/expo/expo/pull/55360), [#55146](https://github.com/expo/expo/pull/55146), [#55148](https://github.com/expo/expo/pull/55148))
  - @expo/ui@59.0.1

## 0.6.0

### Minor Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Add `AppIntentDispatcher.runBackgroundTask(name:params:timeout:)`, which runs a JavaScript task defined with `TaskManager.defineTask` from an intent's `perform()` and returns the value the task resolved with. It requires `expo-task-manager`. ([#51595](https://github.com/expo/expo/pull/51595) by [@behenate](https://github.com/behenate))
- [iOS] Decode donation params on the JavaScript thread through `decode(_:in:)` instead of `from(dictionary:)`, so a `@Record` type works as `DonationParams`. ([#52581](https://github.com/expo/expo/pull/52581) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Build from a checked-in Package.swift that the Expo SwiftPM plugin uses directly when the module is built from source. ([#53378](https://github.com/expo/expo/pull/53378) by [@chrfalch](https://github.com/chrfalch))
- Import `expo-modules-core` APIs from `expo`. These packages declare `expo` but not `expo-modules-core`, so the import resolved only through hoisting and could load a second copy of `expo-modules-core`. ([#53295](https://github.com/expo/expo/pull/53295) by [@maschwenk](https://github.com/maschwenk))
- Updated dependencies. ([#54486](https://github.com/expo/expo/pull/54486), [#53984](https://github.com/expo/expo/pull/53984), [#51972](https://github.com/expo/expo/pull/51972), [#54474](https://github.com/expo/expo/pull/54474), [#53040](https://github.com/expo/expo/pull/53040), [#54666](https://github.com/expo/expo/pull/54666), [#54671](https://github.com/expo/expo/pull/54671), [#52884](https://github.com/expo/expo/pull/52884), [#52598](https://github.com/expo/expo/pull/52598), [#54361](https://github.com/expo/expo/pull/54361), [#54090](https://github.com/expo/expo/pull/54090), [#54068](https://github.com/expo/expo/pull/54068), [#52844](https://github.com/expo/expo/pull/52844), [#52376](https://github.com/expo/expo/pull/52376), [#52227](https://github.com/expo/expo/pull/52227), [#53781](https://github.com/expo/expo/pull/53781), [#53765](https://github.com/expo/expo/pull/53765), [#54992](https://github.com/expo/expo/pull/54992), [#54720](https://github.com/expo/expo/pull/54720), [#52439](https://github.com/expo/expo/pull/52439), [#53401](https://github.com/expo/expo/pull/53401), [#53399](https://github.com/expo/expo/pull/53399), [#53485](https://github.com/expo/expo/pull/53485), [#52993](https://github.com/expo/expo/pull/52993), [#52190](https://github.com/expo/expo/pull/52190), [#53494](https://github.com/expo/expo/pull/53494), [#52323](https://github.com/expo/expo/pull/52323), [#47930](https://github.com/expo/expo/pull/47930), [#51030](https://github.com/expo/expo/pull/51030), [#52189](https://github.com/expo/expo/pull/52189), [#53375](https://github.com/expo/expo/pull/53375), [#52312](https://github.com/expo/expo/pull/52312), [#52682](https://github.com/expo/expo/pull/52682), [#52112](https://github.com/expo/expo/pull/52112), [#55130](https://github.com/expo/expo/pull/55130), [#52807](https://github.com/expo/expo/pull/52807), [#52820](https://github.com/expo/expo/pull/52820), [#54014](https://github.com/expo/expo/pull/54014), [#52225](https://github.com/expo/expo/pull/52225), [#52362](https://github.com/expo/expo/pull/52362), [#53492](https://github.com/expo/expo/pull/53492), [#53088](https://github.com/expo/expo/pull/53088), [#52616](https://github.com/expo/expo/pull/52616), [#52653](https://github.com/expo/expo/pull/52653), [#52402](https://github.com/expo/expo/pull/52402), [#52265](https://github.com/expo/expo/pull/52265), [#52186](https://github.com/expo/expo/pull/52186), [#52464](https://github.com/expo/expo/pull/52464), [#53122](https://github.com/expo/expo/pull/53122), [#53573](https://github.com/expo/expo/pull/53573), [#54872](https://github.com/expo/expo/pull/54872), [#53767](https://github.com/expo/expo/pull/53767), [#54773](https://github.com/expo/expo/pull/54773), [#51607](https://github.com/expo/expo/pull/51607), [#52609](https://github.com/expo/expo/pull/52609), [#52606](https://github.com/expo/expo/pull/52606), [#54406](https://github.com/expo/expo/pull/54406), [#54830](https://github.com/expo/expo/pull/54830), [#54546](https://github.com/expo/expo/pull/54546), [#54575](https://github.com/expo/expo/pull/54575), [#54330](https://github.com/expo/expo/pull/54330), [#54831](https://github.com/expo/expo/pull/54831), [#53866](https://github.com/expo/expo/pull/53866), [#54563](https://github.com/expo/expo/pull/54563), [#54545](https://github.com/expo/expo/pull/54545), [#53975](https://github.com/expo/expo/pull/53975), [#54428](https://github.com/expo/expo/pull/54428), [#54533](https://github.com/expo/expo/pull/54533), [#53970](https://github.com/expo/expo/pull/53970), [#54699](https://github.com/expo/expo/pull/54699), [#55064](https://github.com/expo/expo/pull/55064), [#54470](https://github.com/expo/expo/pull/54470), [#54936](https://github.com/expo/expo/pull/54936), [#53717](https://github.com/expo/expo/pull/53717), [#53663](https://github.com/expo/expo/pull/53663), [#55229](https://github.com/expo/expo/pull/55229), [#52899](https://github.com/expo/expo/pull/52899), [#52116](https://github.com/expo/expo/pull/52116), [#54302](https://github.com/expo/expo/pull/54302), [#53901](https://github.com/expo/expo/pull/53901), [#53294](https://github.com/expo/expo/pull/53294), [#46549](https://github.com/expo/expo/pull/46549), [#52792](https://github.com/expo/expo/pull/52792), [#54060](https://github.com/expo/expo/pull/54060), [#53704](https://github.com/expo/expo/pull/53704))
  - @expo/ui@59.0.0

## 0.5.12

### Patch Changes

- Updated dependencies. ([#51934](https://github.com/expo/expo/pull/51934), [#51118](https://github.com/expo/expo/pull/51118), [#51119](https://github.com/expo/expo/pull/51119), [#52047](https://github.com/expo/expo/pull/52047), [#51117](https://github.com/expo/expo/pull/51117), [#51120](https://github.com/expo/expo/pull/51120), [#52010](https://github.com/expo/expo/pull/52010))
  - @expo/ui@58.0.23

## 0.5.11

### Patch Changes

- Updated dependencies. ([#51896](https://github.com/expo/expo/pull/51896), [#51988](https://github.com/expo/expo/pull/51988), [#51914](https://github.com/expo/expo/pull/51914), [#51954](https://github.com/expo/expo/pull/51954), [#51650](https://github.com/expo/expo/pull/51650), [#51958](https://github.com/expo/expo/pull/51958), [#51888](https://github.com/expo/expo/pull/51888), [#51971](https://github.com/expo/expo/pull/51971), [#50024](https://github.com/expo/expo/pull/50024), [#51906](https://github.com/expo/expo/pull/51906), [#51899](https://github.com/expo/expo/pull/51899), [#51904](https://github.com/expo/expo/pull/51904), [#51651](https://github.com/expo/expo/pull/51651), [#51698](https://github.com/expo/expo/pull/51698), [#51889](https://github.com/expo/expo/pull/51889), [#51799](https://github.com/expo/expo/pull/51799), [#51867](https://github.com/expo/expo/pull/51867))
  - @expo/ui@58.0.22

## 0.5.10

### Patch Changes

- Updated dependencies. ([#51704](https://github.com/expo/expo/pull/51704), [#51775](https://github.com/expo/expo/pull/51775))
  - @expo/ui@58.0.21

## 0.5.9

### Patch Changes

- Updated dependencies. ([#51617](https://github.com/expo/expo/pull/51617))
  - @expo/ui@58.0.20

## 0.5.8

### Patch Changes

- Updated dependencies. ([#51632](https://github.com/expo/expo/pull/51632), [#51636](https://github.com/expo/expo/pull/51636))
  - @expo/ui@58.0.19

## 0.5.7

### Patch Changes

- Updated dependencies. ([#51459](https://github.com/expo/expo/pull/51459), [#51563](https://github.com/expo/expo/pull/51563), [#51606](https://github.com/expo/expo/pull/51606))
  - @expo/ui@58.0.18

## 0.5.6

### Patch Changes

- Updated dependencies. ([#51480](https://github.com/expo/expo/pull/51480), [#51426](https://github.com/expo/expo/pull/51426))
  - @expo/ui@58.0.17

## 0.5.5

### Patch Changes

- Updated dependencies. ([#51368](https://github.com/expo/expo/pull/51368), [#51319](https://github.com/expo/expo/pull/51319), [#51237](https://github.com/expo/expo/pull/51237), [#50715](https://github.com/expo/expo/pull/50715), [#50727](https://github.com/expo/expo/pull/50727), [#51412](https://github.com/expo/expo/pull/51412), [#51322](https://github.com/expo/expo/pull/51322), [#51351](https://github.com/expo/expo/pull/51351))
  - @expo/ui@58.0.16

## 0.5.4

### Patch Changes

- Updated dependencies. ([#51283](https://github.com/expo/expo/pull/51283), [#51274](https://github.com/expo/expo/pull/51274), [#51163](https://github.com/expo/expo/pull/51163), [#51196](https://github.com/expo/expo/pull/51196), [#50369](https://github.com/expo/expo/pull/50369))
  - @expo/ui@58.0.15

## 0.5.3

### Patch Changes

- Updated dependencies. ([#50941](https://github.com/expo/expo/pull/50941), [#50860](https://github.com/expo/expo/pull/50860))
  - @expo/ui@58.0.14

## 0.5.2

### Patch Changes

- Ship an agent skill for App Intents setup, invocation handling, entity catalogs, donations, and Spotlight in the npm package. ([#51070](https://github.com/expo/expo/pull/51070) by [@behenate](https://github.com/behenate))
- Add a `--donations` option and prompt to `npx expo-app-intents init` that scaffolds donation code for the selected examples. ([#50967](https://github.com/expo/expo/pull/50967) by [@behenate](https://github.com/behenate))
- Updated dependencies. ([#50893](https://github.com/expo/expo/pull/50893), [#51116](https://github.com/expo/expo/pull/51116), [#51007](https://github.com/expo/expo/pull/51007), [#50910](https://github.com/expo/expo/pull/50910), [#50909](https://github.com/expo/expo/pull/50909), [#51108](https://github.com/expo/expo/pull/51108))
  - @expo/ui@58.0.13

## 0.5.1

### Patch Changes

- Updated dependencies. ([#50984](https://github.com/expo/expo/pull/50984), [#50927](https://github.com/expo/expo/pull/50927), [#50687](https://github.com/expo/expo/pull/50687))
  - @expo/ui@58.0.12

## 0.5.0

### Minor Changes

- Add `donateIntentAsync()` and `deleteDonationsAsync()` to donate App Intents to the system. ([#50760](https://github.com/expo/expo/pull/50760) by [@chrfalch](https://github.com/chrfalch))

### Patch Changes

- Updated dependencies. ([#50881](https://github.com/expo/expo/pull/50881), [#49933](https://github.com/expo/expo/pull/49933))
  - @expo/ui@58.0.11

## 0.4.8

### Patch Changes

- Updated dependencies. ([#50801](https://github.com/expo/expo/pull/50801), [#49986](https://github.com/expo/expo/pull/49986), [#50674](https://github.com/expo/expo/pull/50674), [#50786](https://github.com/expo/expo/pull/50786), [#50851](https://github.com/expo/expo/pull/50851))
  - @expo/ui@58.0.10

## 0.4.7

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762), [#50579](https://github.com/expo/expo/pull/50579), [#50693](https://github.com/expo/expo/pull/50693))
  - @expo/ui@58.0.9

## 0.4.6 — 2026-09-28

_This version does not introduce any user-facing changes._

## 0.4.5 — 2026-09-25

_This version does not introduce any user-facing changes._

## 0.4.4 — 2026-09-23

### 🐛 Bug fixes

- Annotate the mail example templates with macOS availability so `npx expo-app-intents init` output works on macOS. ([#50525](https://github.com/expo/expo/pull/50525) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.4.3 — 2026-09-22

_This version does not introduce any user-facing changes._

## 0.4.2 — 2026-09-21

### 🐛 Bug fixes

- Fix the duplicate setup check in `init` reporting Windows-style paths, which also made its tests fail on Windows. ([#50175](https://github.com/expo/expo/pull/50175) by [@alanjhughes](https://github.com/alanjhughes))

## 0.4.1 — 2026-09-16

_This version does not introduce any user-facing changes._

## 0.4.0 — 2026-09-15

_This version does not introduce any user-facing changes._

## 0.3.0 — 2026-09-14

### 🎉 New features

- [iOS] Add `AppEntityView`, a UIKit wrapper for associating React Native content with an App Entity. ([#49663](https://github.com/expo/expo/pull/49663) by [@behenate](https://github.com/behenate))

### 🐛 Bug fixes

- [iOS] Drop macOS from the podspec platforms to fix `pod install` failing with "Unable to find a specification for `ExpoUI`". ([#50065](https://github.com/expo/expo/pull/50065) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.2.0 — 2026-09-10

### 🎉 New features

- Add docs. ([#47226](https://github.com/expo/expo/pull/47226) by [@behenate](https://github.com/behenate))
- Add cli tool. ([#47223](https://github.com/expo/expo/pull/47223) by [@behenate](https://github.com/behenate))
- Initial release. ([#47207](https://github.com/expo/expo/pull/47207) by [@behenate](https://github.com/behenate))
