---
"expo-file-system": minor
---

`File.slice()` is now lazy. It returns a `FileSlice` that reads only the requested byte range when you consume it, instead of reading the whole file into memory.
