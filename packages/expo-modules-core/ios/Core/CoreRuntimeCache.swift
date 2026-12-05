// Copyright 2026-present 650 Industries. All rights reserved.

@_spi(Internal) import ExpoModulesJSI

/// Reference wrapper so a noncopyable `JavaScriptFunction` can be cached in `CoreRuntimeCache` and borrowed on use.
internal final class CachedJavaScriptFunction {
  let function: JavaScriptFunction

  init(_ function: consuming JavaScriptFunction) {
    self.function = function
  }
}

/// Values that expo-modules-core caches in each runtime. They are cached under one key, so they take one slot in the
/// cache of each runtime instead of one slot each. Add a new value here rather than a new key. `pairedObjects` is
/// created together with the cache. The other values are created on their first use.
@JavaScriptActor
internal final class CoreRuntimeCache {
  /// The app context that prepared the runtime, stored by the first `AppContext.from(runtime:)` that finds it. The
  /// reference is weak, so only the `global.expo` native state decides how long the app context lives (see
  /// `AppContext.NativeState`).
  weak var appContext: AppContext?

  /// The JS objects that this runtime pairs with the native states of event emitters whose primary runtime is another
  /// runtime, and their event listeners.
  let pairedObjects = PairedObjects()

  /// The module objects of a runtime other than the main runtime.
  var moduleObjects = ModuleObjects()

  /// The prototypes of shared object classes in a runtime other than the main runtime.
  lazy var sharedObjectPrototypes = SharedObjectPrototypes()

  private var cachedEventEmitterPropNames: EventEmitterPropNames?
  private var cachedBaseSharedObjectPrototypes: BaseSharedObjectPrototypes?
  private var cachedNativeTagPropName: JavaScriptPropNameID?
  private var cachedCopyMissingOwnDescriptors: CachedJavaScriptFunction?

  /// Returns the name of the `__nativeTag` property of a host instance, which `make` creates on the first call.
  func nativeTagPropName(_ make: () -> JavaScriptPropNameID) -> JavaScriptPropNameID {
    if let name = cachedNativeTagPropName {
      return name
    }
    let name = make()
    cachedNativeTagPropName = name
    return name
  }

  /// Returns the property names that the event emitter reads, which `make` creates on the first call.
  func eventEmitterPropNames(_ make: () -> EventEmitterPropNames) -> EventEmitterPropNames {
    if let names = cachedEventEmitterPropNames {
      return names
    }
    let names = make()
    cachedEventEmitterPropNames = names
    return names
  }

  /// Returns the prototypes of the base `SharedObject` and `SharedRef` classes, which `make` reads on the first call.
  /// If `make` throws, nothing is stored and the next call tries again.
  func baseSharedObjectPrototypes(
    _ make: () throws -> BaseSharedObjectPrototypes
  ) rethrows -> BaseSharedObjectPrototypes {
    if let prototypes = cachedBaseSharedObjectPrototypes {
      return prototypes
    }
    let prototypes = try make()
    cachedBaseSharedObjectPrototypes = prototypes
    return prototypes
  }

  /// Returns the cached helper that copies missing own property descriptors from one object to another, evaluating
  /// `make` on the first call. If `make` throws, nothing is stored and the next call tries again.
  func copyMissingOwnDescriptors(
    _ make: () throws -> JavaScriptFunction
  ) rethrows -> CachedJavaScriptFunction {
    if let cached = cachedCopyMissingOwnDescriptors {
      return cached
    }
    let cached = CachedJavaScriptFunction(try make())
    cachedCopyMissingOwnDescriptors = cached
    return cached
  }
}

private let coreRuntimeCacheKey = JavaScriptRuntime.Cache.Key<CoreRuntimeCache>()

extension JavaScriptRuntime {
  /// The values that expo-modules-core caches in this runtime, created on first use.
  @JavaScriptActor
  internal var coreRuntimeCache: CoreRuntimeCache {
    return cached(coreRuntimeCacheKey) {
      return CoreRuntimeCache()
    }
  }

  /// The values that expo-modules-core caches in this runtime, without a retain, or `nil` when they aren't created
  /// yet. The runtime keeps them until it is torn down.
  @JavaScriptActor
  internal var unretainedCoreRuntimeCache: Unmanaged<CoreRuntimeCache>? {
    return unretainedCachedValue(for: coreRuntimeCacheKey)
  }
}
