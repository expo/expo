---
'@expo/cli': patch
---

Add `--arch <archs>` to `expo run:android` to build for specific ABIs, for example `--arch x86_64`. When the selected device can't run the requested ABIs, the app is built and the install is skipped.
