internal import React
@_spi(Internal) import ExpoModulesJSI

/// Holds a reference to the module instance and caches its definition.
public final class ModuleHolder {
  /**
   Name of the module.
   */
  private(set) var _name: String?

  /**
   Instance of the module.
   */
  private(set) var module: AnyModule

  /**
   A weak reference to the app context.
   */
  private(set) weak var appContext: AppContext?

  /**
   JavaScript object that represents the module instance in the runtime.
   */
  @JavaScriptActor
  private var javaScriptObject: JavaScriptObject?

  /// The native state of `javaScriptObject`, which keeps its event listeners.
  @JavaScriptActor
  private var eventEmitterState: ModuleEventEmitterNativeState?

  /// The ID for the next created holder.
  private static let nextHolderId = Mutex<UInt64>(0)

  /// Whether the destruction hooks of the module ran.
  private let didDestroyModule = Mutex(false)

  /// Whether a worklet runtime asked for the module when the module isn't available in worklet runtimes.
  private let didWarnAboutWorklets = Mutex(false)

  /// A process-wide unique ID of the holder. Module objects cached by attached runtimes are tied to it.
  private let holderId: UInt64 = ModuleHolder.nextHolderId.withLock { id in
    defer { id += 1 }
    return id
  }

  /**
   Caches the definition of the module type.
   */
  let definition: ModuleDefinition

  /**
   The `@ExpoView` views that the module registers with `@ExpoModule(views:)`, keyed by the view name,
   which is the view's `_jsName`. When the definition has no views, the first one is also the
   module's default view, as the first view of the definition is. A view whose name another view of
   the module already has isn't included.
   */
  let nativeViewTypes: [String: any AnyNativeView.Type]

  /**
   The module's name. Prefers the name passed at registration, then a non-empty `Name(…)` from the
   definition, and finally `_jsName` — the `@ExpoModule` macro's synthesized name, defaulting to the
   module type name.
   */
  var name: String {
    if let _name {
      return _name
    }
    if !definition.name.isEmpty {
      return definition.name
    }
    return type(of: module)._jsName
  }

  /**
   Number of JavaScript listeners attached to the module.
   */
  var listenersCount: Int = 0

  init(appContext: AppContext, module: AnyModule, name: String?) {
    self.appContext = appContext
    self._name = name
    self.module = module
    self.definition = ModuleHolder.buildDefinition(for: module)
    self.nativeViewTypes = ModuleHolder.nativeViewTypes(of: module, definitionViews: definition.views)
    (module as? BaseModule)?.holder = self
    post(event: .moduleCreate)
  }

  /// Merges the entries from `_synthesizedDefinition()` into the user-authored definition. Only module
  /// binaries built with earlier `@ExpoModule` macros return any, so other modules take the fast path.
  private static func buildDefinition(for module: AnyModule) -> ModuleDefinition {
    let userDefinition = module.definition()
    let synthesized = module._synthesizedDefinition()
    let definition =
      synthesized.isEmpty
      ? userDefinition
      : ModuleDefinition(definitions: synthesized + userDefinition.rawDefinitions)

    // A macro module describes its name through the synthesized `_jsName` rather than a `Name(…)`
    // entry, so fill it in here. The definition's name backs `__expo_module_name__` and the view
    // prototype keys, which legacy event-emitter and view-manager compatibility paths look up by
    // the registered module name — they'd otherwise key off an empty string.
    if definition.name.isEmpty {
      definition.name = type(of: module)._jsName
    }
    return definition
  }

  private static func nativeViewTypes(
    of module: AnyModule,
    definitionViews: [String: AnyViewDefinition]
  ) -> [String: any AnyNativeView.Type] {
    var viewTypes: [String: any AnyNativeView.Type] = [:]

    for viewType in type(of: module)._viewTypes {
      let viewName = viewType._jsName

      if viewTypes[viewName] != nil || definitionViews[viewName] != nil {
        log.error(
          "The view '\(viewType)' of module '\(type(of: module))' isn't registered, because the module already has a view named '\(viewName)'"
        )
        continue
      }
      if viewTypes.isEmpty && definitionViews.isEmpty {
        viewTypes[DEFAULT_MODULE_VIEW] = viewType
      }
      viewTypes[viewName] = viewType
    }
    return viewTypes
  }

  // MARK: Constants

  /**
   Merges all `constants` definitions into one dictionary.
   */
  func getLegacyConstants() -> [String: Any?] {
    return definition.getLegacyConstants()
  }

  /// Lends the module object of the main runtime for the duration of `body`, or returns `nil` when the holder hasn't
  /// built it.
  @JavaScriptActor
  func withEventTarget<R>(_ body: (borrowing JavaScriptObject) throws -> R) rethrows -> R? {
    guard javaScriptObject != nil else {
      return nil
    }
    return try body(javaScriptObject!)
  }

  @JavaScriptActor
  func getJavaScriptValue() -> JavaScriptValue? {
    if javaScriptObject == nil {
      javaScriptObject = createJavaScriptModuleObject()
    }
    return javaScriptObject?.asValue()
  }

  /// Returns the module object in a runtime other than the main runtime. The object has only the members that
  /// the `@ExpoModule` macro binds. It is built in that runtime and cached by it. Returns `nil` for a module without
  /// the `.availableInWorklets` option of the macro.
  @JavaScriptActor
  func getJavaScriptValue(inAttachedRuntime runtime: JavaScriptRuntime) -> JavaScriptValue? {
    guard type(of: module)._isAvailableInWorklets else {
      let shouldWarn = didWarnAboutWorklets.withLock { didWarn in
        defer { didWarn = true }
        return !didWarn
      }
      if shouldWarn {
        log.warn(
          "The '\(name)' module isn't available in worklet runtimes, so it's undefined in a worklet. "
            + "Call the module from the React Native runtime, or opt the module in with "
            + "`@ExpoModule(.availableInWorklets)` when its `@JS` members are safe to call from more than one thread."
        )
      }
      return nil
    }
    let cache = runtime.coreRuntimeCache
    if let object = cache.moduleObjects.objects[holderId] {
      return object.withUnwrappedValue { $0.asValue() }
    }
    do {
      let object = try createJavaScriptModuleObject(in: runtime)
      let value = object.asValue()
      cache.moduleObjects.objects[holderId] = object.ref()
      return value
    } catch {
      log.error("Building the module object failed: \(error)")
      return nil
    }
  }

  /// Gives `object` the native state of the module objects when `object` is the module object of an attached runtime
  /// that the runtime built before the main runtime built its own, so the events of the module reach its listeners.
  /// Returns `nil` when `object` is not such a module object, when the main runtime has no module object yet, or when
  /// the engine doesn't allow a native state on `object`, for example a frozen object.
  @JavaScriptActor
  static func joinModuleNativeState(
    _ object: borrowing JavaScriptObject,
    in runtime: JavaScriptRuntime
  ) -> EventEmitterNativeState? {
    let moduleObjects = runtime.coreRuntimeCache.moduleObjects.objects
    guard !moduleObjects.isEmpty else {
      return nil
    }
    // Strict equality runs no JavaScript, unlike a read of a property of `object`.
    let objectValue = object.asValue()
    var holderId: UInt64?
    for (id, ref) in moduleObjects {
      guard let candidate = ref.withUnwrappedValue({ $0.asValue() }) else {
        continue
      }
      if candidate.isEqual(to: objectValue) {
        holderId = id
        break
      }
    }
    guard
      let holderId,
      let holder = AppContext.from(runtime: runtime)?.allModuleHolders.first(where: { $0.holderId == holderId }),
      let nativeState = (holder.module as? BaseModule)?._eventDispatcher.moduleNativeState,
      !nativeState.isPrimaryRuntime(runtime),
      object.trySetNativeState(nativeState)
    else {
      return nil
    }
    nativeState.setJavaScriptObject(object, inOtherRuntime: runtime)
    return nativeState
  }

  /// Calls the listeners of the event with the payload and the module object as `this`. A module without a module
  /// object has no listeners, so the object isn't built for the event.
  @JavaScriptActor
  func dispatchEvent(event: String, payload: borrowing JavaScriptValue, in runtime: JavaScriptRuntime) {
    eventEmitterState?.dispatchEvent(event: event, payload: payload, in: runtime)
  }

  @JavaScriptActor
  func releaseJavaScriptObject() {
    (module as? BaseModule)?._eventDispatcher.endModuleTarget(holderId: holderId)
    // The native state keeps the listeners and the module object, values of the runtime that is going away. The
    // module object can't use it after that either.
    eventEmitterState?.releaseRuntimeValues()
    eventEmitterState?.releaseOtherRuntimeValues()
    eventEmitterState = nil
    javaScriptObject = nil
  }

  /// Stops sending the events of the module to this holder's module objects, and releases the values that their native
  /// state keeps in each runtime on the thread of that runtime. The registry calls it when it drops this holder,
  /// because the module object of an attached runtime can keep the native state alive after the main runtime is gone.
  /// A holder that a package also has stays in use, so it doesn't change.
  func endEventTarget() {
    if let appContext, appContext.packageRegistryHas(self) {
      return
    }
    (module as? BaseModule)?._eventDispatcher.endModuleTarget(holderId: holderId)
    guard let appContext, let scheduler = try? appContext.runtime.scheduler else {
      return
    }
    // The task below keeps the holder alive, so the module is destroyed now, when the registry drops it. The hooks run
    // before the task is scheduled, so they don't run while the JavaScript thread releases the module object.
    destroyModule()

    // The app context also releases the holder if the runtime is destroyed before the task runs.
    appContext.droppedModuleHolders.withLock { $0.append(self) }

    // The registry no longer has this holder, and the task uses it only on the JavaScript thread.
    nonisolated(unsafe) let holder = self
    scheduler.schedule { _ in
      holder.releaseDroppedJavaScriptObject()
    }
  }

  /// Calls the destruction hooks of the module, `willDestroy()` and `OnDestroy`, unless they already ran.
  private func destroyModule() {
    let didDestroy = didDestroyModule.withLock { didDestroy in
      defer {
        didDestroy = true
      }
      return didDestroy
    }
    guard !didDestroy else {
      return
    }
    module.willDestroy()
    post(event: .moduleDestroy)
  }

  /// Releases the module object of a holder that the registry dropped. JS can keep that object, so it loses the native
  /// state too. A listener that JS adds to it later then gets a native state of its own, and doesn't start the events of
  /// the unregistered module.
  @JavaScriptActor
  private func releaseDroppedJavaScriptObject() {
    // Keep the app context alive until `javaScriptObject` is released and this holder is removed from
    // `droppedModuleHolders`. An app context that owns its runtime, such as `TestAppContext`, destroys the runtime
    // inline when this thread releases its last reference, so that release must come after `unsetNativeState()`.
    let appContext = self.appContext
    withExtendedLifetime(appContext) {
      if javaScriptObject != nil {
        javaScriptObject!.unsetNativeState()
      }
      releaseJavaScriptObject()
      appContext?.droppedModuleHolders.withLock { holders in
        holders.removeAll { $0 === self }
      }
    }
  }

  // MARK: JavaScript Module Object

  /**
   Creates the JavaScript object that will be used to communicate with the native module.
   The object is prefilled with module's constants and functions.
   JavaScript can access it through `global.expo.modules[moduleName]`.
   - Note: The object will be `nil` when the runtime is unavailable (e.g. remote debugger is enabled).
   */
  @JavaScriptActor
  private func createJavaScriptModuleObject() -> JavaScriptObject? {
    // It might be impossible to create any object at the moment (e.g. remote debugging, app context destroyed)
    guard let appContext else {
      return nil
    }
    do {
      log.info("Creating JS object for module '\(name)'")
      let object = try definition.build(appContext: appContext)

      // Install the `@SharedObject` and `@JSClass` classes the `@ExpoModule` macro registers by type.
      for classType in type(of: module)._classTypes {
        object.setProperty(classType._jsName, value: try appContext.getJavaScriptClass(classType))
      }

      // Install the `@JS` members the `@ExpoModule` macro binds directly into the JS object
      // (the direct-JSI path). A no-op for modules that don't use the macro.
      try module._decorateModule(object: object, in: appContext.runtime)

      installNativeViewComponents(on: object)

      let eventObservers =
        definition.eventObservers.isEmpty ? nil : EventObservers(definitions: definition.eventObservers)
      let eventEmitterState = ModuleEventEmitterNativeState(
        module: module,
        appContext: appContext,
        eventObservers: eventObservers,
        runtime: try appContext.runtime,
        holderId: holderId
      )
      object.setNativeState(eventEmitterState)
      eventEmitterState.setModuleObject(object.asValue().getObject())
      self.eventEmitterState = eventEmitterState
      (module as? BaseModule)?._eventDispatcher.setModuleTarget(eventEmitterState)

      return object
    } catch {
      log.error("Building the module object failed: \(error)")
      return nil
    }
  }

  // MARK: Native view components

  /**
   The non-enumerable property of the module object that holds the component of the module's default view.
   It must stay in sync with `DEFAULT_VIEW_PROPERTY` in `NativeViewComponent.tsx`.
   */
  static let defaultViewPropertyName = "__expo_default_view__"

  /**
   Defines a lazy getter on the module object for each `@ExpoView` view. The first read creates the view's
   React component with `expo.__createNativeViewComponent` and replaces the getter with the component,
   so later reads don't call native. The default view is a separate component under the module's own component name.
   */
  @JavaScriptActor
  private func installNativeViewComponents(on object: borrowing JavaScriptObject) {
    let moduleName = name

    for (viewName, viewType) in nativeViewTypes {
      let isDefaultView = viewName == DEFAULT_MODULE_VIEW
      let propertyName = isDefaultView ? ModuleHolder.defaultViewPropertyName : viewName

      if !isDefaultView && object.hasProperty(viewName) {
        log.error("The view '\(viewName)' isn't added to the module '\(name)', because the module already has a property with this name")
        continue
      }
      let options: JavaScriptObject.PropertyOptions = isDefaultView ? [.configurable] : [.configurable, .enumerable]
      object.defineLazyProperty(propertyName, options: options) { _, runtime in
        let config = NativeViewComponentConfig(
          viewType: viewType,
          componentName: ExpoFabricView.componentName(moduleName: moduleName, viewName: viewName)
        )
        return try NativeViewComponentFactory.create(config, in: runtime)
      }
    }
  }

  /// Creates the module object in a runtime other than the main runtime. The members of the `definition()` DSL
  /// are built in the main runtime only, so the object has only the `@JS` members.
  @JavaScriptActor
  private func createJavaScriptModuleObject(in runtime: JavaScriptRuntime) throws -> JavaScriptObject {
    let object = try runtime.global()
      .getPropertyAsObject(globalCoreObjectPropertyName)
      .getPropertyAsFunction("NativeModule")
      .callAsConstructor()
      .asObject()

    try module._decorateModule(object: object, in: runtime)

    // Give the module object a name like in the main runtime. It's used for compatibility reasons, see `EventEmitter.ts`.
    object.defineProperty("__expo_module_name__", value: name, options: [])

    // The module objects of all runtimes share the native state of the main runtime's module object, so the events of
    // the module reach the listeners here too. When the main runtime has no module object yet, this object joins the
    // native state when it gets its first listener (see `joinModuleNativeState(_:in:)`).
    if let nativeState = (module as? BaseModule)?._eventDispatcher.moduleNativeState,
      object.setNativeStateIfAlive(nativeState)
    {
      nativeState.setJavaScriptObject(object, inOtherRuntime: runtime)
    }
    return object
  }

  // MARK: Listening to native events

  func listeners(forEvent event: EventName) -> [EventListener] {
    return definition.eventListeners.filter {
      $0.name == event
    }
  }

  func post(event: EventName) {
    // The app lifecycle events come from `UIApplication`/`NSApplication` notifications on the main thread.
    nonisolated(unsafe) let module = module
    switch event {
    case .appEntersForeground:
      MainActor.assumeIsolated { module.appWillEnterForeground() }
    case .appBecomesActive:
      MainActor.assumeIsolated { module.appDidBecomeActive() }
    case .appEntersBackground:
      MainActor.assumeIsolated { module.appDidEnterBackground() }
    default:
      break
    }
    listeners(forEvent: event).forEach {
      try? $0.call(module, nil)
    }
  }

  func post<PayloadType>(event: EventName, payload: PayloadType?) {
    listeners(forEvent: event).forEach {
      try? $0.call(module, payload)
    }
  }

  // MARK: Deallocation

  deinit {
    destroyModule()
  }
}

/// The native state of the module objects of a module, and the target of the native events of the module. Its primary
/// runtime is the main runtime. The module objects of attached runtimes share it, so the events reach their listeners
/// too. In the main runtime, instead of the observing functions of the JS object, it calls the listening hooks of the
/// module, `didStartListening(event:)` and `didStopListening(event:)`, and the `OnStartObserving` and `OnStopObserving`
/// definitions.
internal final class ModuleEventEmitterNativeState: EventEmitterNativeState, @unchecked Sendable {
  private weak var module: AnyModule?
  internal private(set) weak var appContext: AppContext?
  private let eventObservers: EventObservers?

  /// The event dispatcher of the module. It keeps this native state as its target while the holder has a module object.
  private let moduleEventDispatcher: EventDispatcher?

  /// The scheduler of the main runtime, which the events of the module go to.
  internal let scheduler: JavaScriptRuntime.Scheduler

  /// The ID of the holder that made this native state, so the holder ends only its own target.
  internal let holderId: UInt64

  /// The module object of the main runtime, which the listeners there get as `this`. Used only on the thread of the
  /// main runtime. The holder releases it before that runtime is destroyed (see `releaseRuntimeValues()`).
  @exclusivity(unchecked)
  private var moduleObject: JavaScriptObject?

  init(
    module: AnyModule,
    appContext: AppContext,
    eventObservers: EventObservers?,
    runtime: JavaScriptRuntime,
    holderId: UInt64
  ) {
    self.module = module
    self.appContext = appContext
    self.eventObservers = eventObservers
    self.moduleEventDispatcher = (module as? BaseModule)?._eventDispatcher
    self.scheduler = runtime.scheduler
    self.holderId = holderId
    super.init(primaryRuntimeId: runtime.id)
  }

  internal override var eventDispatcher: EventDispatcher? {
    return moduleEventDispatcher
  }

  /// The type of the module, for warnings.
  internal var moduleType: Any.Type {
    guard let module else {
      return ModuleEventEmitterNativeState.self
    }
    return type(of: module)
  }

  /// Keeps the module object of the main runtime. Call it on the thread of the main runtime.
  internal func setModuleObject(_ object: consuming JavaScriptObject) {
    moduleObject = consume object
  }

  /// Removes the listeners and the module object of the main runtime. Call it on the thread of the main runtime before
  /// the runtime is destroyed, because the module object of an attached runtime can keep this native state alive for
  /// longer.
  internal func releaseRuntimeValues() {
    removePrimaryListeners()
    moduleObject = nil
  }

  /// Calls the listeners of the event in the main runtime with the payload and the module object as `this`.
  @JavaScriptActor
  internal func dispatchEvent(event: String, payload: borrowing JavaScriptValue, in runtime: JavaScriptRuntime) {
    guard let eventListeners = listeners(in: runtime)?.listeners(of: event), moduleObject != nil else {
      return
    }
    EventListeners.call(eventListeners, this: moduleObject!, payload: payload, in: runtime)
  }

  @JavaScriptActor
  override func listeningDidChange(
    _ emitter: borrowing JavaScriptObject,
    event: String,
    eventValue: borrowing JavaScriptBorrowedValue,
    isListening: Bool,
    in runtime: JavaScriptRuntime
  ) throws {
    // The listeners of an attached runtime don't start the module's events. That runtime calls the observing functions
    // of its module object, as it did before the module objects shared this native state.
    guard isPrimaryRuntime(runtime) else {
      try super.listeningDidChange(emitter, event: event, eventValue: eventValue, isListening: isListening, in: runtime)
      return
    }
    if isListening {
      module?.didStartListening(event: event)
    } else {
      module?.didStopListening(event: event)
    }
    guard let eventObservers, let appContext else {
      return
    }
    if isListening {
      eventObservers.didStartListening(event: event, appContext: appContext)
    } else {
      eventObservers.didStopListening(event: event, appContext: appContext)
    }
  }
}

/// The module objects that a runtime other than the main runtime caches, by the ID of their holder. A key is not the
/// module name: modules of different packages can have the same name, and the registry can replace a module under
/// the same name.
internal struct ModuleObjects {
  var objects: [UInt64: JavaScriptObject.Ref] = [:]
}
