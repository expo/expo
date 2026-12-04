---
'@expo/cli': patch
---

Wait for a dev server running in another process before `expo run:ios` and `expo run:android` launch the app, so it doesn't fail to connect while that server is still starting.
