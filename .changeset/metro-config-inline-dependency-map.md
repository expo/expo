---
"@expo/metro-config": patch
---

Support `serializer.unstable_inlineDependencyMap` with `transformer.unstable_dependencyMapReservedName`. The serializer now writes dependency module IDs into each module, as Metro's serializer does.
