// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

import ExpoModulesJSI

@testable import ExpoModulesCore

@Suite("AppContext")
@JavaScriptActor
struct AppContextTests {
  let appContext = AppContext.create()
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  @Test
  func `recovers the app context from the runtime`() throws {
    let recovered = AppContext.from(runtime: try runtime)
    #expect(recovered === appContext)
  }
  @Test
  func `from(runtime:) returns nil for a runtime without the core object`() {
    // A bare runtime that was never prepared by an app context has no `global.expo`.
    let bareRuntime = JavaScriptRuntime()
    #expect(AppContext.from(runtime: bareRuntime) == nil)
  }

  @Test
  func `an app context with its own runtime is deallocated once released`() {
    weak var weakAppContext: AppContext?
    do {
      let appContext = AppContext.create()
      weakAppContext = appContext
    }
    #expect(weakAppContext == nil)
  }

  @Test
  func `the native state pins an app context that does not own its runtime`() {
    weak var weakAppContext: AppContext?
    let runtime = JavaScriptRuntime()
    do {
      let appContext = AppContext()
      weakAppContext = appContext
      let coreObject = runtime.createObject()
      coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
      runtime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])
    }
    #expect(weakAppContext != nil)
  }

  // A `weak` reference to the runtime gives it a side table, and then every retain and release of the runtime takes
  // the slow path. Host functions get the runtime as an argument, and other code that must not keep the runtime alive
  // holds `runtime.handle`. This test fails when preparing the runtime references it weakly.
  @Test
  func `preparing the runtime does not give it a side table`() throws {
    // `hasSideTable` must see the side table that a `weak` reference creates, or the checks below would pass
    // for any object.
    let probe = SideTableProbe()
    #expect(!hasSideTable(probe))
    weak var weakProbe = probe
    #expect(hasSideTable(probe))
    _ = weakProbe
    #expect(try !hasSideTable(runtime))
    #expect(try !hasSideTable(runtime.handle))
  }

  // MARK: - from(runtime:) cache

  @Test
  func `from(runtime:) finds an app context that prepares the runtime after a miss`() {
    let runtime = JavaScriptRuntime()
    #expect(AppContext.from(runtime: runtime) == nil)

    let coreObject = runtime.createObject()
    coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
    runtime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])

    #expect(AppContext.from(runtime: runtime) === appContext)
  }

  @Test
  func `from(runtime:) returns nil after the found app context is released`() {
    let runtime = JavaScriptRuntime()
    do {
      // An app context that owns its runtime isn't pinned by its native state.
      let appContext = AppContext.create()
      let coreObject = runtime.createObject()
      coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
      runtime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])
      #expect(AppContext.from(runtime: runtime) === appContext)
    }
    #expect(AppContext.from(runtime: runtime) == nil)
  }

  @Test
  func `the cache in the runtime doesn't pin the app context`() throws {
    weak var weakAppContext: AppContext?
    let runtime = JavaScriptRuntime()
    do {
      let appContext = AppContext()
      weakAppContext = appContext
      let coreObject = runtime.createObject()
      coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
      runtime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])
      #expect(AppContext.from(runtime: runtime) === appContext)
    }
    // Only the native state pins the app context, so the app context goes away with it.
    try runtime.global().getPropertyAsObject(globalCoreObjectPropertyName).unsetNativeState()
    runtime.collectGarbage { weakAppContext == nil }
    #expect(weakAppContext == nil)
  }

  // MARK: - moduleProviderClassNames

  @Test
  func `maps bundle names to qualified class names`() {
    let classNames = AppContext.moduleProviderClassNames(
      withName: "ExpoModulesProvider",
      bundleNames: ["MyApp"]
    )

    #expect(classNames == [
      "MyApp.ExpoModulesProvider"
    ])
  }

  @Test
  func `deduplicates identical candidates`() {
    let classNames = AppContext.moduleProviderClassNames(
      withName: "ExpoModulesProvider",
      bundleNames: ["ExpoApp", "ExpoApp"]
    )

    #expect(classNames == [
      "ExpoApp.ExpoModulesProvider"
    ])
  }

  @Test
  func `preserves order and emits both candidates when CFBundleExecutable differs from CFBundleName`() {
    // When CFBundleExecutable differs from CFBundleName (e.g. dotted bundle name), both
    // candidates are emitted with the executable-derived one first, since the Swift module name
    // is derived from it.
    let classNames = AppContext.moduleProviderClassNames(
      withName: "ExpoModulesProvider",
      bundleNames: ["Universal_internal", "Universal.internal"]
    )

    #expect(classNames == [
      "Universal_internal.ExpoModulesProvider",
      "Universal.internal.ExpoModulesProvider"
    ])
  }

  @Test
  func `also emits the c99-mangled candidate for a digit-first bundle name`() {
    // `CFBundleExecutable` is the raw product name, but Xcode derives the Swift module name from
    // `$(PRODUCT_NAME:c99extidentifier)`, so an app named `123myapp` builds into the module
    // `_23myapp` and the unmangled candidate misses the generated provider entirely.
    let classNames = AppContext.moduleProviderClassNames(
      withName: "ExpoModulesProvider",
      bundleNames: ["123myapp"]
    )

    #expect(classNames == [
      "123myapp.ExpoModulesProvider",
      "_23myapp.ExpoModulesProvider"
    ])
  }

  // MARK: - appIdentifier

  @Test
  func `app contexts get increasing indices`() {
    let first = AppContext()
    let second = AppContext()
    #expect(second.appIndex > first.appIndex)
  }

  @Test
  func `app contexts get distinct identifiers`() {
    let first = AppContext()
    let second = AppContext()
    #expect(first.appIdentifier != second.appIdentifier)
  }

  @Test
  func `the first app context has no identifier`() {
    #expect(AppContext.appIdentifier(forIndex: 0) == nil)
  }

  @Test
  func `later app contexts use their index as the identifier`() {
    #expect(AppContext.appIdentifier(forIndex: 1) == "1")
    #expect(AppContext.appIdentifier(forIndex: 42) == "42")
  }

  // MARK: - NativeState

  @Suite("NativeState")
  @JavaScriptActor
  struct NativeStateTests {
    let appContext = AppContext.create()
    var runtime: ExpoRuntime {
      get throws {
        try appContext.runtime
      }
    }

    @Test
    func `is attached to the core object`() throws {
      let coreObject = try runtime.global().getPropertyAsObject("expo")
      let nativeState = coreObject.getNativeState(as: AppContext.NativeState.self)
      #expect(nativeState != nil)
      #expect(nativeState?.appContext === appContext)
    }

    @Test
    func `the main runtime's installed native state owns the app context lifecycle`() throws {
      // The real `prepareRuntime` path (run by `AppContext.create()`) must install a state that
      // owns the lifecycle, otherwise the main runtime's teardown wouldn't destroy the context.
      let coreObject = try runtime.global().getPropertyAsObject("expo")
      let nativeState = coreObject.getNativeState(as: AppContext.NativeState.self)
      #expect(nativeState?.ownsLifecycle == true)
    }

    @Test
    func `installing the native state twice keeps the first one`() throws {
      // The installer guards on `hasNativeState()`, so re-running it must not replace the state
      // already attached by `prepareRuntime`.
      let coreObject = try runtime.global().getPropertyAsObject("expo")
      let original = coreObject.getNativeState(as: AppContext.NativeState.self)
      #expect(original != nil)

      let installer = ExpoRuntimeInstaller(appContext: appContext, runtime: try runtime)
      installer.installAppContextNativeState(on: coreObject, ownsLifecycle: true)

      #expect(coreObject.getNativeState(as: AppContext.NativeState.self) === original)
    }

    @Test
    func `deallocator fires once when the native state is released`() throws {
      var deallocatorCallCount = 0
      let runtime = JavaScriptRuntime()
      let coreObject = runtime.createObject()
      let nativeState = AppContext.NativeState(appContext: appContext, ownsLifecycle: false)
      nativeState.setDeallocator { _ in
        deallocatorCallCount += 1
      }
      coreObject.setNativeState(nativeState)

      coreObject.unsetNativeState()
      runtime.collectGarbage { deallocatorCallCount == 1 }

      #expect(deallocatorCallCount == 1)
    }

    @Test
    func `deallocator fires once even when the native state is attached to several objects`() throws {
      var deallocatorCallCount = 0
      let runtime = JavaScriptRuntime()
      let firstObject = runtime.createObject()
      let secondObject = runtime.createObject()
      let nativeState = AppContext.NativeState(appContext: appContext, ownsLifecycle: false)
      nativeState.setDeallocator { _ in
        deallocatorCallCount += 1
      }
      firstObject.setNativeState(nativeState)
      secondObject.setNativeState(nativeState)

      // Releasing the first holder must not fire the deallocator while the second still holds it.
      // `secondObject` keeps a strong ref, so no number of collections may release the pointee;
      // this assertion needs a fixed number of passes, not a retry loop, because it is waiting for
      // something that must never happen.
      firstObject.unsetNativeState()
      runtime.collectGarbage()
      #expect(deallocatorCallCount == 0)

      // Releasing the last holder fires it exactly once.
      secondObject.unsetNativeState()
      runtime.collectGarbage { deallocatorCallCount == 1 }
      #expect(deallocatorCallCount == 1)
    }

    @Test
    func `one app context prepares several runtimes and recovers from each`() throws {
      // Each runtime gets its own native state pointing at the same app context, mirroring how
      // `prepareRuntime` / `prepareUIRuntime` install one per runtime. Runtimes (reference
      // types) are kept alive in the array; their core objects stay reachable through
      // `global.expo`.
      let runtimes = (0..<3).map { _ in JavaScriptRuntime() }

      for runtime in runtimes {
        let coreObject = runtime.createObject()
        coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
        runtime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])
      }

      for runtime in runtimes {
        #expect(AppContext.from(runtime: runtime) === appContext)
      }
    }

    @Test
    func `releasing a subordinate runtime's native state does not destroy the app context`() throws {
      // A subordinate runtime (e.g. the UI runtime) is installed with `ownsLifecycle: false`,
      // so tearing it down must not destroy an app context that still backs other runtimes.
      let appContext = AppContext.create()
      // The app context's own (main) runtime stays alive throughout this test.
      _ = try appContext.runtime

      // Stand in for a subordinate runtime: its own native state pointing at the same app context.
      let subordinateRuntime = JavaScriptRuntime()
      let coreObject = subordinateRuntime.createObject()
      coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
      subordinateRuntime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])

      // Tear the subordinate runtime down.
      try subordinateRuntime.global().getPropertyAsObject(globalCoreObjectPropertyName).unsetNativeState()
      subordinateRuntime.collectGarbage()

      // The app context survived: its main runtime is still recoverable.
      #expect(throws: Never.self) {
        _ = try appContext.runtime
      }
    }

    @Test
    func `releasing the main runtime's native state destroys the app context`() throws {
      let appContext = AppContext.create()

      // Stand in for the main runtime: a native state installed with `ownsLifecycle: true`.
      let mainRuntime = JavaScriptRuntime()
      let coreObject = mainRuntime.createObject()
      coreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: true))
      mainRuntime.global().defineProperty(globalCoreObjectPropertyName, value: coreObject, options: [.enumerable])

      // Tearing it down runs `destroy()`, which unpins the app context's runtime.
      try mainRuntime.global().getPropertyAsObject(globalCoreObjectPropertyName).unsetNativeState()
      mainRuntime.collectGarbage { (try? appContext.runtime) == nil }

      #expect(throws: Exceptions.RuntimeLost.self) {
        _ = try appContext.runtime
      }
    }

    @Test
    func `subordinate runtime teardown leaves the app context backing the main runtime intact`() throws {
      // The exact regression `ownsLifecycle` guards against: one app context backs both a main
      // and a subordinate runtime. The subordinate is released first and must not destroy the
      // context; only the later main-runtime teardown does.
      //
      // `AppContext.create()` already installs the owning (main) native state on the app
      // context's own runtime, mirroring `prepareRuntime`. The subordinate is attached the same
      // way `prepareUIRuntime` would, with `ownsLifecycle: false`.
      let appContext = AppContext.create()
      let mainRuntime = try appContext.runtime

      let subordinateRuntime = JavaScriptRuntime()
      let subordinateCoreObject = subordinateRuntime.createObject()
      subordinateCoreObject.setNativeState(AppContext.NativeState(appContext: appContext, ownsLifecycle: false))
      subordinateRuntime.global().defineProperty(globalCoreObjectPropertyName, value: subordinateCoreObject, options: [.enumerable])

      // Both runtimes recover the same app context while alive.
      #expect(AppContext.from(runtime: mainRuntime) === appContext)
      #expect(AppContext.from(runtime: subordinateRuntime) === appContext)

      // Tear the subordinate down first: it must not destroy the shared app context.
      try subordinateRuntime.global().getPropertyAsObject(globalCoreObjectPropertyName).unsetNativeState()
      subordinateRuntime.collectGarbage()

      #expect(throws: Never.self) {
        _ = try appContext.runtime
      }
      #expect(AppContext.from(runtime: mainRuntime) === appContext)

      // Now tear the main runtime down: this one owns the lifecycle, so it destroys the context.
      try mainRuntime.global().getPropertyAsObject(globalCoreObjectPropertyName).unsetNativeState()
      mainRuntime.collectGarbage { (try? appContext.runtime) == nil }

      #expect(throws: Exceptions.RuntimeLost.self) {
        _ = try appContext.runtime
      }
    }

    @Test
    func `destroy is safe to run repeatedly`() throws {
      // The owning runtime's deallocator calls `appContext.destroy()`; it must tolerate being
      // called more than once (e.g. the `_runtime = nil` path plus the deallocator).
      let appContext = AppContext.create()
      appContext.destroy()
      appContext.destroy()

      // After destruction the runtime is unpinned and can no longer be recovered.
      #expect(throws: Exceptions.RuntimeLost.self) {
        _ = try appContext.runtime
      }
    }
  }

  @Suite("Attached runtimes")
  @JavaScriptActor
  struct AttachedRuntimeTests {
    let appContext = AppContext.create()

    func attachRuntime() throws -> JavaScriptRuntime {
      let runtime = JavaScriptRuntime()
      try appContext.attach(runtime: runtime)
      return runtime
    }

    @Test
    func `attaches several runtimes to one app context`() throws {
      let firstRuntime = try attachRuntime()
      let secondRuntime = try attachRuntime()
      #expect(AppContext.from(runtime: firstRuntime) === appContext)
      #expect(AppContext.from(runtime: secondRuntime) === appContext)
      #expect(AppContext.from(runtime: try appContext.runtime) === appContext)
    }

    @Test
    func `an attached runtime does not own the app context lifecycle`() throws {
      let attachedRuntime = try attachRuntime()
      let coreObject = try attachedRuntime.global().getPropertyAsObject("expo")
      #expect(coreObject.getNativeState(as: AppContext.NativeState.self)?.ownsLifecycle == false)
    }

    @Test
    func `attaching a runtime again does nothing`() throws {
      let attachedRuntime = try attachRuntime()
      try attachedRuntime.eval("expo.marker = 1")
      try appContext.attach(runtime: attachedRuntime)
      #expect(try attachedRuntime.eval("expo.marker").asInt() == 1)
      #expect(AppContext.from(runtime: attachedRuntime) === appContext)
    }

    @Test
    func `rejects a runtime of another app context`() throws {
      let otherAppContext = AppContext.create()
      let attachedRuntime = JavaScriptRuntime()
      try otherAppContext.attach(runtime: attachedRuntime)
      #expect(throws: RuntimeAttachedToAnotherAppContextException.self) {
        try appContext.attach(runtime: attachedRuntime)
      }
      #expect(throws: RuntimeAttachedToAnotherAppContextException.self) {
        try appContext.attach(runtime: try otherAppContext.runtime)
      }
      #expect(AppContext.from(runtime: attachedRuntime) === otherAppContext)
    }

    @Test
    func `rejects a runtime of a released app context`() throws {
      let attachedRuntime = JavaScriptRuntime()
      weak var weakOtherAppContext: AppContext?
      do {
        let otherAppContext = AppContext.create()
        weakOtherAppContext = otherAppContext
        try otherAppContext.attach(runtime: attachedRuntime)
      }
      #expect(weakOtherAppContext == nil)
      #expect(AppContext.from(runtime: attachedRuntime) == nil)
      #expect(throws: RuntimeAttachedToAnotherAppContextException.self) {
        try appContext.attach(runtime: attachedRuntime)
      }
    }

    @Test
    func `installs the base classes in an attached runtime`() throws {
      let attachedRuntime = try attachRuntime()
      #expect(try attachedRuntime.eval("typeof expo.EventEmitter").asString() == "function")
      #expect(try attachedRuntime.eval("typeof expo.SharedObject").asString() == "function")
      #expect(try attachedRuntime.eval("typeof expo.SharedRef").asString() == "function")
      #expect(try attachedRuntime.eval("typeof expo.NativeModule").asString() == "function")
      #expect(try attachedRuntime.eval("typeof expo.modules").asString() == "object")
    }

    @Test
    func `gives an empty module object for a module without macro members in an attached runtime`() throws {
      appContext.moduleRegistry.register(holder: mockWorkletModuleHolder(appContext) {
        Name("DefinitionOnly")
        Function("ping") { "pong" }
      })
      let attachedRuntime = try attachRuntime()
      #expect(try attachedRuntime.eval("typeof expo.modules.DefinitionOnly").asString() == "object")
      #expect(try attachedRuntime.eval("typeof expo.modules.DefinitionOnly.ping").asString() == "undefined")
    }

    @Test
    func `gives no module object for a module that isn't available in worklets in an attached runtime`() throws {
      appContext.moduleRegistry.register(holder: mockModuleHolder(appContext) {
        Name("MainRuntimeOnly")
        Function("ping") { "pong" }
      })
      let attachedRuntime = try attachRuntime()
      #expect(try appContext.runtime.eval("typeof expo.modules.MainRuntimeOnly").asString() == "object")
      #expect(try attachedRuntime.eval("typeof expo.modules.MainRuntimeOnly").asString() == "undefined")
    }

    @Test
    func `binds the macro members of the core module in an attached runtime`() throws {
      let attachedRuntime = try attachRuntime()
      #expect(try attachedRuntime.eval("typeof expo.installOnUIRuntime").asString() == "function")
    }
  }

  @Suite("Added runtimes")
  @JavaScriptActor
  struct AddedRuntimeTests {
    let appContext = TestAppContext()

    @Test
    func `an added runtime runs scheduled work on its own thread`() throws {
      let addedRuntime = try appContext.addRuntime()
      let mainThreadID = try appContext.runtime.execute { currentThreadID() }
      let addedThreadID = try addedRuntime.execute { currentThreadID() }
      #expect(mainThreadID != addedThreadID)
      #expect(addedThreadID != currentThreadID())
    }

    @Test
    func `an added runtime settles promises`() async throws {
      let addedRuntime = try appContext.addRuntime()
      let result = try await addedRuntime.evalAsync("Promise.resolve('settled')")
      #expect(try result.asString() == "settled")
    }
  }
}

private func currentThreadID() -> UInt64 {
  var threadID: UInt64 = 0
  pthread_threadid_np(nil, &threadID)
  return threadID
}

@Suite("AppContext services")
struct AppContextServicesTests {
  @Test
  func `creates the file system once when many threads read it first`() {
    for _ in 0..<50 {
      let appContext = AppContext()
      let fileSystems = ObjectIdentifiers()

      runTogether(threads: 16) {
        fileSystems.insert(appContext.fileSystem)
      }

      #expect(fileSystems.count == 1)
    }
  }
}

/// Starts the threads, waits until all of them run, and then calls `body` on all of them at the same moment.
private func runTogether(threads count: Int, _ body: @escaping @Sendable () -> Void) {
  let startLine = StartLine(count: count)
  let group = DispatchGroup()
  for _ in 0..<count {
    group.enter()
    Thread {
      startLine.arriveAndWait()
      body()
      group.leave()
    }.start()
  }
  group.wait()
}

private final class StartLine: @unchecked Sendable {
  private let lock = NSLock()
  private let count: Int
  private var arrived = 0

  init(count: Int) {
    self.count = count
  }

  func arriveAndWait() {
    lock.withLock { arrived += 1 }
    while lock.withLock({ arrived < count }) {
      sched_yield()
    }
  }
}

private final class ObjectIdentifiers: @unchecked Sendable {
  private let lock = NSLock()
  private var identifiers = Set<ObjectIdentifier?>()

  var count: Int {
    lock.withLock { identifiers.count }
  }

  func insert(_ object: AnyObject?) {
    let identifier = object.map(ObjectIdentifier.init)
    lock.withLock { _ = identifiers.insert(identifier) }
  }
}

private final class SideTableProbe {}

/// Whether the object has a side table, which a `weak` reference to it creates and which stays for the rest of its
/// life. Reads an ABI detail of 64-bit platforms: the top two bits of the reference count word, `UseSlowRC` and
/// `SideTableMark`, are both set. `JavaScriptRuntimeTests.swift` in `expo-modules-jsi` has the same function.
private func hasSideTable(_ object: AnyObject) -> Bool {
  let referenceCountBits = Unmanaged.passUnretained(object).toOpaque().load(fromByteOffset: 8, as: UInt64.self)
  return referenceCountBits >> 62 == 0b11
}
