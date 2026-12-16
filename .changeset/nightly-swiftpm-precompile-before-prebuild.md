---
'create-expo-nightly': patch
---

Precompile the Expo modules before prebuild when you use `--swiftpm`, because `expo prebuild` now sets up Swift Package Manager on macOS. `--no-install` now skips only the CocoaPods install.
