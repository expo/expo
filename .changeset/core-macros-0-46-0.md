---
'expo-modules-core': patch
---

[iOS] Update `expo-modules-macros` to 0.46.0. `@Event` getters now capture `self._eventDispatcher` directly instead of `[weak self]` and dispatch through `_dispatch`, `_dispatchInline`, and `_dispatchBlocking`. `@Event` no longer accepts `AnyArgument` payloads and now supports free-form `Any` types (such as `(sending [String: Any]) -> Void`) alongside `JavaScriptEncodable` types and tuples.
