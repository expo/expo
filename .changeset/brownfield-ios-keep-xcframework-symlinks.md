---
'expo-brownfield': patch
---

[iOS] Fix the `The signature of "React.xcframework" cannot be verified` build error in the host app with React Native 0.89.1. `build:ios` now keeps the relative symlinks of the React Native XCFrameworks when it copies them.
