---
"@expo/config-plugins": patch
---

Throw `UnsupportedXcodeProjectFormatError` with conversion steps when an iOS project uses the Xcode 27.2 `project.xcproj` format, instead of reporting a missing `project.pbxproj`.
