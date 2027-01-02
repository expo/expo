---
'expo-router': patch
---

Fix `useFocusEffect` and `<Redirect>` not running on the screen that a `Protected` guard shows instead of the route the app opens on, and `navigation.isFocused()` returning `false` on that screen until the navigation state updates.
