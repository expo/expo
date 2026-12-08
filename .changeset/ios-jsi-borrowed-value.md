---
'expo-modules-jsi': major
---

[iOS] `JavaScriptUnownedValue` is renamed to `JavaScriptBorrowedValue`. The methods that lend one are renamed too: `JavaScriptValuesBuffer.borrowedValue(at:)`, `JavaScriptValue.withBorrowedValue(in:_:)`, `JavaScriptObject.withBorrowedProperty(_:_:)` and `JavaScriptArray.mapBorrowed(_:)`.
