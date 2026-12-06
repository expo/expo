---
'babel-preset-expo': patch
'@expo/cli': patch
---

Refer to `use dom` components relative to the project root in development, so a Metro cache shared by git worktrees no longer points a worktree at another worktree's file.
