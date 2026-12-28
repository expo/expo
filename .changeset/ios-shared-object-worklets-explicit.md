---
'expo-modules-core': patch
---

[iOS] A `@SharedObject` subclass without the `.availableInWorklets` option no longer gets the option from its superclass, so an instance in a worklet doesn't have the `@JS` members of that subclass.
