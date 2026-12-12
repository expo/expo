# expo-media-session

## 59.1.0

### Minor Changes

- [iOS] A module built from its checked-in Package.swift can depend on the `ExpoMediaSessionHeaders` package, which the SwiftPM plugin emits over the new `ExpoMediaSessionHeaders.xcframework` of `expo-media-session`. `expo-media-session` publishes its precompiled XCFrameworks, including the headers XCFramework, in the npm package. ([#54849](https://github.com/expo/expo/pull/54849) by [@alanjhughes](https://github.com/alanjhughes))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Minor Changes

- Add `expo-media-session`, which owns the audio session, audio focus and Now Playing for Expo packages. ([#53224](https://github.com/expo/expo/pull/53224) by [@alanjhughes](https://github.com/alanjhughes))
