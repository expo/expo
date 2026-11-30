---
'expo-router': major
---

A navigation to a route that a failing `Protected` guard without `redirectTo` blocks now does nothing, when the navigator that contains the guard is mounted. Previously, it opened the anchor route of the navigator. Set `redirectTo` to a route name to open another route instead.
