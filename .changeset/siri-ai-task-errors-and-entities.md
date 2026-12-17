---
'expo-app-intents': patch
'expo-modules-core': patch
'expo-task-manager': patch
---

[iOS] `AppIntentDispatcher.runBackgroundTask(name:params:timeout:)` now throws `AppIntentTaskError` for every failure except cancellation. When `perform()` rethrows it, Siri and Shortcuts show the message that the JavaScript task threw, in place of a generic failure. For other failures, they show the error description. `underlyingError` has the original error. `EXTaskRunner` now puts the message that the JavaScript task threw under `EXTaskRunnerJavaScriptMessageKey` in the error `userInfo`.

[iOS] Add `AppIntentEntityStore.entity(ofKind:id:)` and `entity(ofKind:from:)`, which return the catalog entity with an id, or the entity that a background task result names by its id. When the catalog does not have the entity, Siri says "That item is not available.", which apps can translate under the key `expo-app-intents.entity-not-available`.
