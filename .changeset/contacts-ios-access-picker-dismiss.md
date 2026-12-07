---
'expo-contacts': patch
---

[iOS] Fix `presentAccessPicker` never settling when the contact access picker is dismissed with a swipe, which made later calls reject with `AccessPickerAlreadyPresentedException`.
