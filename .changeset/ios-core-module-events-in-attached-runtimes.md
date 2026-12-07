---
'expo-modules-core': minor
---

[iOS] The events of a native module now also reach its listeners in attached runtimes, for example the worklets UI runtime. Listeners there don't start the module's events: `OnStartObserving` and `didStartListening(event:)` still follow the listeners of the main runtime. These events reach only the listeners of the main runtime: events with a `[String: Any]` or `AnyArgument` payload, and events sent with `emitInline`, `emitBlocking`, `@Event(.inline)` or `@Event(.blocking)`. When an attached runtime adds a listener to its module object before the main runtime uses the module, that module object gets no events, also for the listeners that it gets later.
