---
'@expo/metro-config': patch
---

Attach a non-enumerable `EXPO_STOCK_SERIALIZER_SYMBOL` callback identity record to the stock serializer returned by `getDefaultConfig` so `@expo/cli` can verify whether serializer callbacks are unmodified when reusing cached dev bundles across unrelated file edits.
