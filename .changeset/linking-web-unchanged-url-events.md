---
'expo-linking': patch
---

[Web] Stop `Linking.addEventListener('url')` from firing on window messages, such as those from an embedded iframe, when the page URL is unchanged.
