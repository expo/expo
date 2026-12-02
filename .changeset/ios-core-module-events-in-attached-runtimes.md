---
'expo-modules-core': minor
---

[iOS] The events of a native module now also reach its listeners in attached runtimes, for example the worklets UI runtime. Listeners there don't start the module's events: `OnStartObserving` and `didStartListening(event:)` still follow the listeners of the main runtime. A listener that an attached runtime adds before the main runtime uses the module gets no events.
