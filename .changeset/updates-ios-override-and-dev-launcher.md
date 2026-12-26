---
'expo-updates': patch
---

[iOS] Validate embedded and runtime-override update URLs before saving overrides to `UserDefaults` (falling back to the embedded URL for invalid persisted overrides), fix nil force-unwraps and hanging `requestRelaunch` promises in `DevLauncherAppController`, and register `DisabledAppController` in `UpdatesControllerRegistry`.
