---
'expo-widgets': patch
---

Fix the widget bundle and layout registry builds failing with config plugins that find the project from `PWD`, such as `react-native-bootsplash`, when `PWD` is not the project root.
