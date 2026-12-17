---
"@expo/cli": patch
---

Stop `expo prebuild --no-clean` and `expo run:ios` with an error when the iOS project uses the Xcode 27.2 `project.xcproj` format, instead of reporting the project as malformed and clearing the `ios` folder.
