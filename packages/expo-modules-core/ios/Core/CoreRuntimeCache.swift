// Copyright 2026-present 650 Industries. All rights reserved.

/// Values that expo-modules-core caches in each runtime. They are cached under one key, so they take one slot in the
/// cache of each runtime instead of one slot each. Add a new value here rather than a new key. Each value is created
/// on its first use.
@JavaScriptActor
internal final class CoreRuntimeCache {
  /// The native state of the `global.expo` object, stored by the first `AppContext.from(runtime:)` that finds it.
  /// The native state can pin the app context (see `AppContext.NativeState`). The runtime clears its cache when it
  /// is torn down, so the cache doesn't keep the app context alive longer than the native state in the JS heap does.
  var appContextState: AppContext.NativeState?

  /// The property names that the event emitter reads.
  var eventEmitterPropNames: EventEmitterPropNames?

  /// The prototypes of the base `SharedObject` and `SharedRef` classes.
  var baseSharedObjectPrototypes: BaseSharedObjectPrototypes?

  /// The prototypes of shared object classes in a runtime other than the main runtime.
  lazy var sharedObjectPrototypes = SharedObjectPrototypes()

  /// The module objects of a runtime other than the main runtime.
  lazy var moduleObjects = ModuleObjects()
}

private let coreRuntimeCacheKey = JavaScriptRuntime.Cache.Key<CoreRuntimeCache>()

extension JavaScriptRuntime {
  /// The values that expo-modules-core caches in this runtime.
  @JavaScriptActor
  internal var coreRuntimeCache: CoreRuntimeCache {
    return cached(coreRuntimeCacheKey) {
      return CoreRuntimeCache()
    }
  }
}
