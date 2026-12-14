---
'expo-contacts': patch
---

[iOS] Fix the build for Mac Catalyst. On Mac Catalyst, `Contact.presentAccessPicker()` and `presentAccessPickerAsync()` reject because the contact access picker is not available there.
