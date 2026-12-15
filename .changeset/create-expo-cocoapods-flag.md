---
'create-expo': patch
---

Use Swift Package Manager for iOS by default. Add `--cocoapods` to keep CocoaPods. `--swiftpm` has no effect and prints a warning. Templates and examples with React Native older than 0.88 stay on CocoaPods. If the installed react-native is older than 0.88, create-expo does not run the Swift Package Manager setup and prints how to continue.
