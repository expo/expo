---
'expo-modules-core': patch
'@expo/ui': patch
---

[iOS] Add the `.availableInWorklets` option to `@ExpoModule` and `@SharedObject` of Expo Modules API 2.0. Only a module with this option is available in worklet runtimes, such as the UI runtime of `react-native-worklets`. Other modules are `undefined` there. An instance that a worklet gets has the `@JS` members of its class only when the class has this option. Otherwise it has only the members of `SharedObject`. Add the option only when the `@JS` members are safe to call from more than one thread. `ObservableState` of `@expo/ui` has the option.
