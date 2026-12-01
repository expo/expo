---
"@expo/metro-config": patch
---

Use native Metro module lowering independently of Babel's import-support selector, emit compiler-injected dependencies as require calls, and report unsupported native transforms without falling back to Babel except for React Native codegen and worklets.
