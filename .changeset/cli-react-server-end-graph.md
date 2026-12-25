---
'@expo/cli': patch
---

End the previous Metro graph and disconnect stale SSR HMR clients before re-initializing a `react-server` graph in `MetroBundlerDevServer._bundleDirectAsync`, preventing unbounded Metro graph and memory growth on rebuilds.
