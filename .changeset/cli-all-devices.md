---
"@expo/cli": patch
---

Allow selecting multiple devices with arrow keys and Space in the `expo run:android --device` and `expo run:ios --device` pickers, including a final Select all devices option. Launch the selection using one Metro server.

On Android, build once for the selected CPU architectures and install and launch concurrently on the selected devices.

On iOS, share one Xcode build per compatible device or simulator platform, start Metro once, and install and launch concurrently on the selection.
