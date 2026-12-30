---
'@expo/cli': patch
---

Cache serialized development server bundles per Metro graph and coalesce concurrent requests so unchanged reloads skip redundant builds while watched file changes and environment reloads revalidate cleanly. In benchmarks on a server-rendered app, unchanged dev reloads run up to 9.6× faster (eliminating redundant Metro builds), concurrent bursts after edits run up to 5.0× faster, and peak process RSS during bursts drops by ~38%.
