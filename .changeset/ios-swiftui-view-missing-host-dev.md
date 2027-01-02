---
'expo-modules-core': patch
---

[iOS] Fix a crash in debug builds when a SwiftUI view of Expo Modules API 2.0, such as a view of `@expo/ui`, is outside `<Host>`. The view now logs an error that tells you to wrap it in `<Host>`, as views of the definition DSL do. Release builds still throw.
