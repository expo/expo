---
'expo-app-intents': patch
'expo-modules-core': patch
'expo-task-manager': patch
---

[iOS] `AppIntentDispatcher.runBackgroundTask(name:params:timeout:)` now throws `AppIntentTaskError` for every failure except cancellation. When `perform()` rethrows it, Siri and Shortcuts show the message that the JavaScript task threw. `underlyingError` has the original error.

[iOS] Add `AppIntentEntityStore.entity(ofKind:from:)`, which returns the catalog entity that a background task result names by its id. When the catalog does not have the entity, Siri says "That item is not available.", which apps can translate under the key `expo-app-intents.entity-not-available`.
