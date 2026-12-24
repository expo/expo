---
'expo-updates': patch
---

[iOS] Fixed an update check that reported "no update available", and an asset download that reported an empty response, when the connection failed after the response headers arrived. [Android] Fixed an unsuccessful asset response losing its HTTP status when its body could not be read.
