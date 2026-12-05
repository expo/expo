---
'expo': patch
---

[iOS] The Expo SwiftPM plugin now applies the `autolinkWhen` condition, with `disabledValue` or `equals`, and the `variants` of the `spmPackages` in a module's `spm.config.json`. The sync fails when the gates and variants on one Podfile property disagree, and when one product declares one Swift package twice. A package gate with `equals` links the package only when the Podfile property has that value. The sync also fails when a target of a checked-in `Package.swift` names a product of a package that its gate leaves out, and for a module whose prebuilt metadata lists SPM packages that it cannot read. With the `expo-image.disable-libdav1d` Podfile property set to `"true"`, the app no longer links `libdav1d`, as with CocoaPods.
