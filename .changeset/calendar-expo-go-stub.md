---
'expo-calendar': patch
---

Fix the `Calendar` static methods in Expo Go. They now throw an error that says the API is not available in Expo Go, instead of `undefined is not a function`.
