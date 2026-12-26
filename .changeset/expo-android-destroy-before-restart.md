---
"expo": patch
---

[Android] Destroy the old React surface before a restarted activity creates a new one. After a display size change, the new React tree could mount before the old tree unmounted.
