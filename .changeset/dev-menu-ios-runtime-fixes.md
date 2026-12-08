---
'expo-dev-menu': patch
'expo-dev-menu-interface': patch
---

[iOS][macOS] Fix macOS bare-`r` key command hijacking and `keyCommandsEnabled` toggle, remove duplicate packager handlers and route dev commands through `DevMenuManager`, omit empty `runtimeVersion`/`hostUrl` while populating `sdkVersion`, enable dev tools in standalone `expo-dev-menu`, synchronize reload callback/app-key teardown, and remove legacy Expo Go dev menu hooks.
