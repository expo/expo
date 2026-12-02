---
'@expo/cli': patch
---

[Internal] Create the `expo compile` output directory before building, so a bad `--output-dir` fails right away.
