---
'@expo/fingerprint': patch
---

Include the Swift and Kotlin files of inline modules, and the Siri skills of `expo-app-intents`, in the fingerprint. Before, a change in these files did not change the fingerprint, so a build could be reused without the change.
