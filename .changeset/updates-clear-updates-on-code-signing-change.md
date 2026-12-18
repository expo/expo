---
"expo-updates": patch
---

Clear the stored updates and their assets when a new build of the app has a different code signing configuration: another certificate, key ID or algorithm, or code signing turned on or off. The signature of an update is verified when the update is downloaded and not again when it is launched, so a new build could launch an update that the previous build had stored and that was never verified against the new certificate.

An app that uses code signing clears its stored updates once, on the first launch after upgrading to this version, and downloads the latest update again.

The stored assets are now also deleted when the updates are cleared because the update URL or the request headers changed. An asset that stayed was reused by a later update with the same asset key without checking its contents.

Saved URL and request header overrides still allow switching channels, but they no longer skip signing checks. A signed build also clears cached updates if their build data is missing.
