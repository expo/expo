---
'@expo/cli': patch
---

[iOS] Use Swift Package Manager for iOS by default in `expo prebuild`. Set `"ios": { "useCocoaPods": true }` in the app config to keep CocoaPods. Prebuild stops with an error when React Native is older than 0.88 and `ios.useCocoaPods` is not set. Prebuild without `--clean` stops with an error when CocoaPods is installed in the existing **ios** directory and `ios.useCocoaPods` is not set. `experiments.swiftPackageManager` is removed and only logs a warning. When the iOS project uses Swift Package Manager, `expo run:ios` syncs its package list before every build instead of running CocoaPods. `--no-install` skips the sync.
