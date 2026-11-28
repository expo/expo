---
'expo-modules-jsi': major
---

[iOS] The native constructor that `JavaScriptRuntime.createClass` takes now gets the runtime as its third parameter (`JavaScriptRuntime.ClassConstructorClosure`), so it doesn't need to capture the runtime. Add the parameter to existing constructors, for example `{ this, arguments, runtime in ... }`.
