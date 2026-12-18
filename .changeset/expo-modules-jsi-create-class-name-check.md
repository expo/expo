---
'expo-modules-jsi': patch
---

[iOS] Make `createClass` about 29 times faster by checking the class name without a regular expression. Modules create their classes when JavaScript first uses them, often at app launch.
