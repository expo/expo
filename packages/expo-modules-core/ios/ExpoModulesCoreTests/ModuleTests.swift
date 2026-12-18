// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import ExpoModulesTestCore
import Foundation
import Testing

@testable import ExpoModulesCore

@Suite("Module")
@JavaScriptActor
struct ModuleTests {

  @Suite("EventEmitter")
  @JavaScriptActor
  struct EventEmitterTests {
    let appContext: AppContext
    var runtime: ExpoRuntime {
      get throws {
        try appContext.runtime
      }
    }

    init() {
      appContext = AppContext.create()
      appContext.moduleRegistry.register(moduleType: TestModule.self, name: nil)
    }

    private var module: TestModule? {
      return appContext.moduleRegistry.get(moduleWithName: "TestModule") as? TestModule
    }

    @Test
    func `emits events with a record payload`() throws {
      try runtime.eval(
        """
        result = null;
        expo.modules.TestModule.addListener('test event', (payload) => { result = payload });
        """
      )

      struct EventPayload: Record {
        @Field var number: Int = 123
        @Field var string: String = "test"
        @Field var boolean: Bool = true
      }

      module?.emit(event: "test event", payload: EventPayload())

      let result = try runtime.eval("result").asObject()

      #expect(try result.getProperty("number").asInt() == 123)
      #expect(try result.getProperty("string").asString() == "test")
      #expect(try result.getProperty("boolean").asBool() == true)
    }

    @Test
    func `emits events with no payload`() throws {
      try runtime.eval(
        """
        result = false;
        expo.modules.TestModule.addListener('ping', () => { result = true });
        """
      )

      module?.emit(event: "ping")

      #expect(try runtime.eval("result").asBool() == true)
    }

    @Test
    func `emits events with a pre-converted JavaScriptValue payload`() throws {
      try runtime.eval(
        """
        result = null;
        expo.modules.TestModule.addListener('test event', (payload) => { result = payload });
        """
      )

      let prebuiltPayload = try runtime.eval("({ kind: 'prebuilt', count: 7 })")

      module?.emit(event: "test event", payload: prebuiltPayload)

      let result = try runtime.eval("result").asObject()

      #expect(try result.getProperty("kind").asString() == "prebuilt")
      #expect(try result.getProperty("count").asInt() == 7)
    }

    @Test
    func `emits primitive payloads`() throws {
      try runtime.eval(
        """
        result = null;
        expo.modules.TestModule.addListener('number', (payload) => { result = payload });
        """
      )

      module?.emit(event: "number", payload: 42)

      #expect(try runtime.eval("result").asInt() == 42)
    }

    @Test
    func `routes each event to its own listeners`() throws {
      try runtime.eval(
        """
        pings = 0;
        numbers = null;
        expo.modules.TestModule.addListener('ping', () => { pings += 1 });
        expo.modules.TestModule.addListener('number', (payload) => { numbers = payload });
        """
      )

      module?.emit(event: "ping")

      #expect(try runtime.eval("pings").asInt() == 1)
      #expect(try runtime.eval("numbers").isNull() == true)
    }

    @Test
    func `does not emit to a removed listener`() throws {
      try runtime.eval(
        """
        count = 0;
        listener = () => { count += 1 };
        expo.modules.TestModule.addListener('ping', listener);
        """
      )

      module?.emit(event: "ping")
      try runtime.eval("expo.modules.TestModule.removeListener('ping', listener)")
      module?.emit(event: "ping")

      #expect(try runtime.eval("count").asInt() == 1)
    }

    @Test
    func `does not crash when emitting with no listeners`() throws {
      module?.emit(event: "ping")
      module?.emit(event: "number", payload: 42)
    }

    @Test
    func `does not crash when emitting from a module not associated with a JS object`() throws {
      // A module that was never registered has no holder, so `withEventTarget`
      // resolves to nil and the defensive branches in the public `emit` overloads should log and
      // return cleanly rather than crash.
      let detached = TestModule(appContext: appContext)

      detached.emit(event: "ignored")
      detached.emit(event: "ignored", payload: ["key": "value"])
      detached.emit(event: "ignored", payload: .undefined())
    }

    @Test
    func `withEventTarget returns nil until the module has a module object`() throws {
      #expect(module?.withEventTarget { _ in true } == nil)

      _ = try runtime.eval("expo.modules.TestModule")
      #expect(module?.withEventTarget { _ in true } == true)
    }

    @Test
    func `unregistering a module that doesn't inherit BaseModule removes the listeners of its module object`() throws {
      appContext.moduleRegistry.register(module: RootListeningModule(appContext: appContext), name: nil)
      try runtime.eval(
        """
        rootModule = expo.modules.RootListeningModule;
        rootModule.addListener('number', () => {});
        """
      )

      appContext.moduleRegistry.unregister(moduleName: "RootListeningModule")
      #expect(try runtime.eval("rootModule.listenerCount('number')").asInt() == 0)
    }
  }

  /// The events of a module in a runtime that the app context attaches, like the worklets UI runtime. The attached
  /// runtime has its own thread.
  @Suite("Events in attached runtimes")
  @JavaScriptActor
  struct AttachedRuntimeEventsTests {
    let appContext: TestAppContext
    var runtime: ExpoRuntime {
      get throws {
        try appContext.runtime
      }
    }

    init() {
      appContext = TestAppContext()
      appContext.moduleRegistry.register(moduleType: ListeningModule.self, name: nil)
    }

    private var module: ListeningModule? {
      return appContext.moduleRegistry.get(moduleWithName: "ListeningModule") as? ListeningModule
    }

    /// Builds the module object of the main runtime, as an app does first, and adds a runtime whose module object,
    /// `attachedModule`, has a listener of `number` that records the payloads in `received`.
    private func addListenerInAttachedRuntime() throws -> JavaScriptRuntime {
      _ = try runtime.eval("expo.modules.ListeningModule")
      let attachedRuntime = try appContext.addRuntime()
      try attachedRuntime.eval(
        """
        received = [];
        attachedModule = expo.modules.ListeningModule;
        subscription = attachedModule.addListener('number', (value) => { received.push(value) });
        """
      )
      return attachedRuntime
    }

    /// Adds a listener of `number` to `mainModule`, the module object of the main runtime, that records the payloads
    /// in `mainReceived`.
    private func addListenerInMainRuntime() throws {
      try runtime.eval(
        """
        mainReceived = [];
        mainModule = expo.modules.ListeningModule;
        mainModule.addListener('number', (value) => { mainReceived.push(value) });
        """
      )
    }

    /// Waits until the runtime has run the work that was scheduled on it before.
    private func waitForScheduledWork(in runtime: JavaScriptRuntime) throws {
      try runtime.execute {}
    }

    @Test
    func `listeners in the main runtime and an attached runtime get a native event once each`() throws {
      try addListenerInMainRuntime()
      let attachedRuntime = try addListenerInAttachedRuntime()

      module?.emit(event: "number", payload: 5)
      module?.emit(event: "number", payload: 6)
      try waitForScheduledWork(in: try runtime)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try runtime.eval("mainReceived.join()").asString() == "5,6")
      #expect(try attachedRuntime.eval("received.join()").asString() == "5,6")
    }

    @Test
    func `a listener in an attached runtime gets the module object of that runtime as this`() throws {
      _ = try runtime.eval("expo.modules.ListeningModule")
      let attachedRuntime = try appContext.addRuntime()
      try attachedRuntime.eval(
        """
        thisIsModule = null;
        expo.modules.ListeningModule.addListener('number', function () {
          thisIsModule = this === expo.modules.ListeningModule;
        });
        """
      )

      module?.emit(event: "number", payload: 5)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try attachedRuntime.eval("thisIsModule").asBool() == true)
    }

    @Test
    func `an attached runtime that builds its module object first gets the events after the main runtime builds its own`()
      throws
    {
      let attachedRuntime = try appContext.addRuntime()
      try attachedRuntime.eval("attachedModule = expo.modules.ListeningModule")
      _ = try runtime.eval("expo.modules.ListeningModule")
      try attachedRuntime.eval(
        """
        received = [];
        attachedModule.addListener('number', (value) => { received.push(value) });
        """
      )

      module?.emit(event: "number", payload: 5)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try attachedRuntime.eval("received.join()").asString() == "5")
    }

    @Test
    func `a listener removed in an attached runtime doesn't get native events`() throws {
      let attachedRuntime = try addListenerInAttachedRuntime()
      try attachedRuntime.eval("subscription.remove()")

      module?.emit(event: "number", payload: 5)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try attachedRuntime.eval("received.length").asInt() == 0)
      #expect(module?._eventDispatcher.moduleNativeState?.listeningRuntimeSchedulers().isEmpty == true)
    }

    @Test
    func `a native event with a dictionary payload reaches only the main runtime`() throws {
      try addListenerInMainRuntime()
      let attachedRuntime = try addListenerInAttachedRuntime()

      let payload: [String: Any] = ["value": 5]
      module?.emit(event: "number", payload: payload)
      try waitForScheduledWork(in: try runtime)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try runtime.eval("mainReceived[0].value").asInt() == 5)
      #expect(try attachedRuntime.eval("received.length").asInt() == 0)
    }

    @Test
    func `releasing the module object removes the listeners in an attached runtime`() throws {
      let attachedRuntime = try addListenerInAttachedRuntime()

      appContext.moduleRegistry.get(moduleHolderForName: "ListeningModule")?.releaseJavaScriptObject()
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try attachedRuntime.eval("expo.modules.ListeningModule.listenerCount('number')").asInt() == 0)
    }

    @Test
    func `an unregistered module doesn't send events to an attached runtime`() throws {
      let attachedRuntime = try addListenerInAttachedRuntime()
      let module = try #require(module)
      appContext.moduleRegistry.unregister(moduleName: "ListeningModule")

      module.emit(event: "number", payload: 5)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try attachedRuntime.eval("received.length").asInt() == 0)
    }

    @Test
    func `unregistering the module removes its listeners in the main runtime and an attached runtime`() throws {
      try addListenerInMainRuntime()
      let attachedRuntime = try addListenerInAttachedRuntime()

      appContext.moduleRegistry.unregister(moduleName: "ListeningModule")
      try waitForScheduledWork(in: try runtime)
      try waitForScheduledWork(in: attachedRuntime)
      #expect(try runtime.eval("mainModule.listenerCount('number')").asInt() == 0)
      #expect(try attachedRuntime.eval("attachedModule.listenerCount('number')").asInt() == 0)
    }

    @Test
    func `destroying the app context before the release of an unregistered module removes its listeners in an attached runtime`()
      throws
    {
      let attachedRuntime = try addListenerInAttachedRuntime()

      // The release that the unregistration schedules on the JavaScript thread of the main runtime doesn't run.
      appContext.pauseJavaScriptThread()
      appContext.moduleRegistry.unregister(moduleName: "ListeningModule")
      appContext.destroy()

      try waitForScheduledWork(in: attachedRuntime)
      #expect(try attachedRuntime.eval("attachedModule.listenerCount('number')").asInt() == 0)
    }

    @Test
    func `a module object that JS keeps after the module is unregistered doesn't start the events of the module`() throws {
      _ = try runtime.eval("keptModule = expo.modules.ListeningModule")
      let module = try #require(module)
      appContext.moduleRegistry.unregister(moduleName: "ListeningModule")
      try waitForScheduledWork(in: try runtime)

      try runtime.eval("keptModule.addListener('number', () => {})")
      #expect(module.startedEvents.isEmpty)
    }

    @Test
    func `unregistering a module that a package also has keeps sending its events`() throws {
      appContext.packageRegistry.register(package: ExpoPackage(modules: [ListeningModule.self]), named: "listening")
      try addListenerInMainRuntime()
      let module = try #require(module)
      appContext.moduleRegistry.unregister(moduleName: "ListeningModule")
      try waitForScheduledWork(in: try runtime)

      module.emit(event: "number", payload: 5)
      try waitForScheduledWork(in: try runtime)
      #expect(try runtime.eval("mainReceived.join()").asString() == "5")
    }

    @Test
    func `adding a listener to a frozen module object of an attached runtime throws`() throws {
      let attachedRuntime = try appContext.addRuntime()
      try attachedRuntime.eval("frozenModule = Object.freeze(expo.modules.ListeningModule)")
      _ = try runtime.eval("expo.modules.ListeningModule")

      #expect(throws: (any Error).self) {
        try attachedRuntime.eval("frozenModule.addListener('number', () => {})")
      }
    }

    @Test
    func `a listener in an attached runtime doesn't start the events of the module`() throws {
      _ = try addListenerInAttachedRuntime()
      #expect(module?.startedEvents.isEmpty == true)

      try runtime.eval("expo.modules.ListeningModule.addListener('number', () => {})")
      #expect(module?.startedEvents == ["number"])
    }
  }

  @Test
  nonisolated func `releasing an unregistered module when the app context drops its last reference does not crash`() throws {
    final class ContextHolder: @unchecked Sendable {
      var context: TestAppContext?
      init(_ context: TestAppContext) {
        self.context = context
      }
    }

    let holder = ContextHolder(TestAppContext())
    weak var weakContext = holder.context
    holder.context!.moduleRegistry.register(moduleType: ListeningModule.self, name: nil)
    try {
      let runtime = try holder.context!.runtime
      _ = try runtime.execute {
        _ = try runtime.eval("expo.modules.ListeningModule")
      }
    }()

    // Pause the JavaScript thread so the scheduled release starts only after the worker holds
    // `droppedModuleHolders`. This makes it likely, but not certain, that the JavaScript thread
    // drops the last strong reference to the app context inside `releaseDroppedJavaScriptObject()`.
    // When the worker drops it instead, the test passes on the unfixed code, but it never fails on the fixed code.
    holder.context!.pauseJavaScriptThread()
    holder.context!.moduleRegistry.unregister(moduleName: "ListeningModule")

    let lockAcquired = DispatchSemaphore(value: 0)
    let releaseLock = DispatchSemaphore(value: 0)
    let workerFinished = DispatchSemaphore(value: 0)

    DispatchQueue(label: "expo.tests.dropped-module-holder").async {
      let localContext = holder.context
      holder.context = nil
      localContext?.droppedModuleHolders.withLock { _ in
        lockAcquired.signal()
        releaseLock.wait()
      }
      workerFinished.signal()
    }

    lockAcquired.wait()
    weakContext?.resumeJavaScriptThread()
    // Let the JavaScript thread enter `releaseDroppedJavaScriptObject()`, retain `appContext`,
    // and block on `droppedModuleHolders`.
    Thread.sleep(forTimeInterval: 0.05)

    releaseLock.signal()
    workerFinished.wait()

    // Wait for the JavaScript thread to finish tearing down the app context.
    let deadline = Date().addingTimeInterval(2.0)
    while weakContext != nil && Date() < deadline {
      Thread.sleep(forTimeInterval: 0.01)
    }
    #expect(weakContext == nil)
  }
}

// MARK: - Test Helpers

private final class TestModule: Module {
  func definition() -> ModuleDefinition {
    Name("TestModule")
    Events("test event", "ping", "number")
  }
}

/// A macro module that doesn't inherit `Module`, so it conforms to `AnyModule` through the extension that the
/// `@ExpoModule` macro adds.
@ExpoModule
private final class RootListeningModule {}

/// A module that records the events that got their first listener. Core builds it in attached runtimes too, like a
/// module with `@ExpoModule(.availableInWorklets)`.
private final class ListeningModule: Module {
  static var _isAvailableInWorklets: Bool {
    return true
  }

  var startedEvents: [String] = []

  override func didStartListening(event: String) {
    startedEvents.append(event)
  }

  func definition() -> ModuleDefinition {
    Name("ListeningModule")
    Events("number")
  }
}
