---
'expo-sqlite': patch
---

[iOS] Fix slower app startup when the app does not include sqlite-vec. Importing `expo-sqlite` searched the bundles of all loaded frameworks for the extension, which blocked the JavaScript thread for about 120 ms in one app on an iPhone 16 Pro.
