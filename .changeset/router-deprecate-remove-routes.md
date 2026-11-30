---
'expo-router': patch
---

Deprecate the `removeRoutes` stack navigator prop and the `REMOVE_ROUTES` stack action. A failing `Protected` guard without `redirectTo`, or with a route name `redirectTo`, removes its routes. SDK 60 will remove the prop and the action.
