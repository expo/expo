---
"@expo/ui": patch
---

[Android] Fix `TooltipBox` tooltips running past the edge of the screen. Rich tooltips without a caret are now centered above their anchor, so they can move even if they already fit on the screen.
