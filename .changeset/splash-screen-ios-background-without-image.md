---
'expo-splash-screen': patch
---

[iOS] Fix the launch screen ignoring `backgroundColor` and `dark.backgroundColor` when no `image` is configured. The generated `SplashScreen.storyboard` now uses the `SplashScreenBackground` color in place of the system background, and drops the template's leftover splash image resource and image constraints.
