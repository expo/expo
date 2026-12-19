---
'expo-modules-core': patch
---

Fix `LegacyEventEmitter` counting a listener twice when `remove()` is called on a subscription after `removeAllListeners`. On Android and web, the module stopped observing events while other listeners were still registered, or did not start observing again.
