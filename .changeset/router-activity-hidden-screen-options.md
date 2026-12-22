---
"expo-router": patch
---

Fix options set with `<Stack.Screen options>` inside a route not applying while `activityEnabled` hides the route, which showed the route name as the header title of a tab that was never opened or that a deep link opened under a modal.
