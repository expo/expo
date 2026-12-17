---
'expo-router': patch
---

Support `letterSpacing` in native stack header styles. `headerTitleStyle` (iOS and Android), `headerLargeTitleStyle` (iOS), `headerBackTitleStyle` (iOS), and the `labelStyle` of header items (iOS) pass it to `react-native-screens`. `Stack.Title` accepts it in `style` and `largeStyle`, and `Stack.Screen.BackButton` accepts it in `style`. Requires `react-native-screens` 4.31.0 or later. Earlier versions ignore it.
