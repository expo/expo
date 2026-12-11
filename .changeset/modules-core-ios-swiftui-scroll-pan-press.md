---
'expo-modules-core': patch
---

[iOS] Fix a drag that starts on SwiftUI content inside a `ScrollView` in a sheet pressing the control when the finger lifts, although the drag scrolled the list. A gate on the window now cancels SwiftUI's gestures inside a hosting view when the scroll view's pan begins, as UIKit already does outside a sheet.
