---
'@expo/cli': patch
---

Fix `expo export` re-evaluating a route's loader bundle once per page, which made memory grow with the number of pages.
