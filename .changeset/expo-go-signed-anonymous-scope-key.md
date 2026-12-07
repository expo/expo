---
'@expo/cli': patch
'@expo/config': patch
---

Sign the Expo Go scope key of projects without an owner, so another development server cannot claim the storage of such a project in Expo Go. Expo CLI keeps a P-256 key in `~/.expo/anonymous-scope-key.pem`, and signs the full manifest together with a challenge that Expo Go sends.

In versions of Expo Go that send the challenge, a project without an owner gets a new `@anonymous-key/` scope key. Data that the project stored in Expo Go before this change is not visible. When Expo Go opens the project at an address that Expo CLI does not know as its own, for example through Docker port mapping or a reverse proxy that `EXPO_PACKAGER_PROXY_URL` does not name, Expo CLI uses the earlier anonymous scope key and prints a warning. The project then uses a different storage folder than at the address that Expo CLI shows.
