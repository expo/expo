---
"@expo/metro-config": patch
---

Narrow `watcher.additionalExts` to `.env` files, so other files ending in `.local` or `.development` are no longer crawled and watched.
