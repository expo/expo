This library has been vendored to remove the dependency on `react-dom` and allow the peerDependency for `react@19.x` to be satisfied.

The `shallowequal` dependency is inlined because the dispatcher only needs its basic, comparator-free behavior.

The `invariant` calls use equivalent conditional `Error` throws to avoid retaining the dependency.

The `react-fast-compare` import points to the vendored copy.

The default browser context uses the existing shared DOM helmet instances. This lets Expo Router mount its browser entry without loading this library until a route imports Head.

This is a fork of `react-helmet-async` https://github.com/staylor/react-helmet-async
