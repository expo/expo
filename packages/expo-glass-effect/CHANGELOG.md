# Changelog

## 59.0.1

### Patch Changes

- [iOS] Fix `GlassView` sometimes keeping its previous appearance after a light/dark change, such as with six or more glass views on screen or after a view grows. ([#56004](https://github.com/expo/expo/pull/56004) by [@invivek26](https://github.com/invivek26))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Add a checked-in Package.swift so that the Expo SwiftPM plugin builds the module directly from it. ([#53210](https://github.com/expo/expo/pull/53210) by [@chrfalch](https://github.com/chrfalch))

## 58.0.5

### Patch Changes

- [iOS] Fix `GlassView` drawing no glass when it fades in after React Native recycles the parent of an earlier `GlassView` into its content. ([#52000](https://github.com/expo/expo/pull/52000) by [@expo-tuft](https://github.com/apps/expo-tuft))

## 58.0.4

### Patch Changes

- Type the `ref` prop of `GlassView` and `GlassContainer` as the `View` instance type. With the strict React Native types, a ref from `useRef<ComponentRef<typeof View>>()` now type-checks. ([#51639](https://github.com/expo/expo/pull/51639) by [@juliusmarminge](https://github.com/juliusmarminge))

## 58.0.3

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.2 — 2026-09-22

### 🐛 Bug fixes

- [iOS] Fix the glass effect not rendering when the view fades in from low opacity ([#48994](https://github.com/expo/expo/pull/48994) by [@Nezz](https://github.com/Nezz))

## 58.0.1 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.0 — 2026-09-10

### 🐛 Bug fixes

- [iOS] Report `isLiquidGlassAvailable` as `true` in apps built with the iOS 27 SDK, which ignores `UIDesignRequiresCompatibility`. ([#49850](https://github.com/expo/expo/pull/49850) by [@tsapeta](https://github.com/tsapeta))

### 💡 Others

- Changed the type of the `GlassView` `tintColor` prop from `string` to `ColorValue`, which the native implementation already accepted, so `PlatformColor` and `DynamicColorIOS` values now type-check. ([#49893](https://github.com/expo/expo/pull/49893) by [@johankasperi](https://github.com/johankasperi))

## 57.0.1 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-05

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

## 55.0.11 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.10 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.9 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.8 - 2026-03-11

### 🐛 Bug fixes

- Fix glass effect not rendering correctly after appearance change while view is off-screen. ([#43771](https://github.com/expo/expo/pull/43771) by [@nishan](https://github.com/intergalacticspacehighway)) ([#43771](https://github.com/expo/expo/pull/43771) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- Fix `isInteractive` prop not being dynamically changeable after mount. ([#43771](https://github.com/expo/expo/pull/43771) by [@nishan](https://github.com/intergalacticspacehighway)) ([#43771](https://github.com/expo/expo/pull/43771) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))

## 55.0.7 — 2026-02-25

### 🐛 Bug fixes

- Fix `isInteractive` not applying when `glassEffectStyle` has `animate: true`. ([#43330](https://github.com/expo/expo/pull/43330) by [@nishan](https://github.com/intergalacticspacehighway))
- Fix glass effect not rendering on first visit to a non-initial tab in tab navigator. ([#43330](https://github.com/expo/expo/pull/43330) by [@nishan](https://github.com/intergalacticspacehighway))

## 55.0.6 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.5 — 2026-02-08

### 🎉 New features

- Add animation config to `glassEffectStyle` ([#42005](https://github.com/expo/expo/pull/42005) by [@nishan](https://github.com/intergalacticspacehighway))

## 55.0.4 — 2026-02-03

_This version does not introduce any user-facing changes._

## 55.0.3 — 2026-01-27

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

- Add ref prop type to `GlassContainer` and `GlassView` components ([#41799](https://github.com/expo/expo/pull/41799) by [@pchalupa](https://github.com/pchalupa))

### 🎉 New features

- Add `isGlassEffectAPIAvailable` API to prevent some iOS 26 beta version crashes ([#40992](https://github.com/expo/expo/pull/40992) by [@nishan](https://github.com/intergalacticspacehighway))
- Add `tvOS` support ([#41962](https://github.com/expo/expo/pull/41962) by [@nishan](https://github.com/intergalacticspacehighway))
- Add `colorScheme` prop to override user interface style of `GlassView` ([#42164](https://github.com/expo/expo/pull/42164) by [@nishan](https://github.com/intergalacticspacehighway))

## 0.1.8 - 2025-12-05

_This version does not introduce any user-facing changes._

## 0.1.7 - 2025-11-13

_This version does not introduce any user-facing changes._

## 0.1.6 - 2025-11-03

### 🐛 Bug fixes

- Fix `border(Left|Right|Start|End)Radius` ([#40780](https://github.com/expo/expo/pull/40780) by [@nishan](https://github.com/intergalacticspacehighway)) ([#40780](https://github.com/expo/expo/pull/40780) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- Fix crash on `UIGlassEffect` initialiser on iOS 26 beta ([#40920](https://github.com/expo/expo/pull/40920) by [@nishan](https://github.com/intergalacticspacehighway)) ([#40920](https://github.com/expo/expo/pull/40920) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))

### 💡 Others

- Fixed XCode 16.4 compilation ([#40686](https://github.com/expo/expo/pull/40686) by [@nishan](https://github.com/intergalacticspacehighway)) ([#40686](https://github.com/expo/expo/pull/40686) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))

## 0.1.5 - 2025-10-28

### 🎉 New features

- Add non-uniform border radius support to `GlassView` ([#40570](https://github.com/expo/expo/pull/40570) by [@nishan](https://github.com/intergalacticspacehighway)) ([#40570](https://github.com/expo/expo/pull/40570) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))

## 0.1.4 - 2025-09-17

### 🐛 Bug fixes

- Set default glass style to regular ([#39732](https://github.com/expo/expo/pull/39732) by [@brentvatne](https://github.com/brentvatne))

## 0.1.3 — 2025-09-12

### 🎉 New features

Add child view support to <GlassView />, allowing child views to inherit animations from the parent view. ([#39595](https://github.com/expo/expo/pull/39595) by [@patrikduksin](https://github.com/patrikduksin))

## 0.1.2 — 2025-09-11

_This version does not introduce any user-facing changes._

## 0.1.1 — 2025-09-04

### 💡 Others

- Move `isLiquidGlassAvailable` function to `ExpoGlassEffect` ([#39349](https://github.com/expo/expo/pull/39349) by [@Ubax](https://github.com/Ubax))

## 0.1.0 — 2025-09-03

_This version does not introduce any user-facing changes._
