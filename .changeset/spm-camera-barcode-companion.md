---
'expo': patch
---

Link the precompiled `ExpoCameraBarcodeScanning` companion in the SwiftPM sync when the `expo.camera.barcode-scanner-enabled` Podfile property is not `false`, instead of failing the sync.
