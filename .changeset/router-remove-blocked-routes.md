---
'expo-router': patch
---

Remove a screen and its route in the same render when a `Protected` guard without `redirectTo` fails, so no empty screen shows, and keep the state of the screen below it.
