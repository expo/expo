# expo-hinge

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Build from a checked-in Package.swift that the Expo SwiftPM plugin uses directly when the module is built from source. ([#53324](https://github.com/expo/expo/pull/53324) by [@chrfalch](https://github.com/chrfalch))

## 58.0.2

### Patch Changes

- Add the optional `expo-hinge/reanimated` entry. `useAnimatedHinge()` returns the hinge as a Reanimated shared value, and `addHingeWorkletListener()` runs a worklet on each hinge change. The UI thread runs both and does not wait for the JavaScript thread. The entry requires `react-native-reanimated` and `react-native-worklets`. ([#51829](https://github.com/expo/expo/pull/51829) by [@pawicao](https://github.com/pawicao))

## 58.0.1

### Patch Changes

- Add Android support. `isAvailable()`, `getHinge()`, `addHingeListener()` and `useHinge()` report the hinge on Android 11 and later, with the angle from the hinge angle sensor and the status from Jetpack WindowManager. ([#51201](https://github.com/expo/expo/pull/51201) by [@azizbecha](https://github.com/azizbecha))

## 58.0.0

- [iOS] Added `expo-hinge`, an app-wide API for the iPhone Duo hinge: `getHinge()`, `isAvailable()`, `addHingeListener()` and the `useHinge()` hook (iOS 27.1+). ([#50912](https://github.com/expo/expo/pull/50912) by [@huntie](https://github.com/huntie))
