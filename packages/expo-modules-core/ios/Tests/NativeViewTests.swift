// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import ExpoModulesTestCore
import Testing

@testable import ExpoModulesCore

// MARK: - Test view

@ViewProps
private struct NativeCardProps {
  var title = "Untitled"
  var radius: Double = 4
  var onTap: () -> Void
}

@ExpoView<NativeCardProps>
private final class NativeCardView: ExpoNativeView {
  var diffs: [NativeCardProps.Diff] = []

  func didUpdateProps(_ diff: NativeCardProps.Diff) {
    diffs.append(diff)
  }
}

@ExpoView<NativeCardProps>
private final class OtherCardView: ExpoNativeView {}

// Each registration test has view types of its own. A view type is registered once per process, and its class
// can be one component only, so another test that registers the same type would change the result.
@ExpoView<NativeCardProps>
private final class RegisteredCardView: ExpoNativeView {
  var diffs: [NativeCardProps.Diff] = []

  func didUpdateProps(_ diff: NativeCardProps.Diff) {
    diffs.append(diff)
  }
}

@ExpoView<NativeCardProps>
private final class FirstSharedNameView: ExpoNativeView {}

@ExpoView<NativeCardProps>
private final class SecondSharedNameView: ExpoNativeView {}

@ExpoView<NativeCardProps>
private final class PackageCardView: ExpoNativeView {}

@ExpoView<NativeCardProps>
private final class TwoNamesCardView: ExpoNativeView {}

@ExpoView<NativeCardProps>
private final class DefaultCardView: ExpoNativeView {}

@ExpoModule("DefaultCards", views: [DefaultCardView.self])
private final class DefaultCardsModule: Module {}

private final class DefaultCardsModulesProvider: ModulesProvider {
  override func getModuleClasses() -> [ExpoModuleTupleType] {
    return [(module: DefaultCardsModule.self, name: nil)]
  }
}

@ExpoModule("NativeCards", views: [NativeCardView.self])
private final class NativeCardsModule: Module {}

@ExpoView<NativeCardProps>("FancyCard")
private final class RenamedCardView: ExpoNativeView {}

@ExpoModule("RenamedCards", views: [RenamedCardView.self])
private final class RenamedCardsModule: Module {}

private enum First {
  @ExpoView<NativeCardProps>
  final class MarkerView: ExpoNativeView {}
}

private enum Second {
  @ExpoView<NativeCardProps>
  final class MarkerView: ExpoNativeView {}
}

@ExpoModule("Markers", views: [First.MarkerView.self, Second.MarkerView.self])
private final class MarkersModule: Module {}

private enum V1 {
  final class NativeCardView: ExpoView {}
}

@ExpoModule("MixedCards", views: [NativeCardView.self, OtherCardView.self])
private final class MixedCardsModule: Module {
  func definition() -> ModuleDefinition {
    View(V1.NativeCardView.self) {}
  }
}

@ExpoModule("CollidingCards", views: [NativeCardView.self])
private final class CollidingCardsModule: Module {
  func definition() -> ModuleDefinition {
    Constant("NativeCardView") { "constant" }
  }
}

// MARK: - Tests

private extension ExpoNativeView {
  /// Applies decoded props the way `ExpoNativeViewObjC` does in `finalizeUpdates:`, as an unretained pointer.
  func update(_ decodedProps: AnyObject?) {
    withExtendedLifetime(decodedProps) {
      updateDecodedProps(decodedProps.map { UnsafeRawPointer(Unmanaged.passUnretained($0).toOpaque()) })
    }
  }
}


/// Applies decoded props to an `@ExpoView` the way `ExpoNativeViewObjC` does when Fabric mounts them.
@Suite
@MainActor
struct NativeViewTests {
  private let view = NativeCardView(frame: .zero)

  private func decoded(
    _ props: NativeCardProps,
    changed: NativeCardProps.PropSet,
    previous: DecodedViewProps<NativeCardProps>? = nil
  ) -> DecodedViewProps<NativeCardProps> {
    return DecodedViewProps(props: props, changedProps: changed, previous: previous)
  }

  @Test
  func `props are the defaults before the first update`() {
    #expect(view.props.title == "Untitled")
    #expect(view.diffs.isEmpty)
  }

  @Test
  func `first update without decoded props applies the defaults`() {
    view.update(nil)

    #expect(view.diffs.count == 1)
    #expect(view.diffs[0].isInitial)
    #expect(view.diffs[0].changedNames == [.title, .radius])
    #expect(view.props.radius == 4)

    // Later props without decoded props have nothing to apply.
    view.update(nil)
    #expect(view.diffs.count == 1)
  }

  @Test
  func `updates give the props changed since the mounted ones`() {
    var props = NativeCardProps()
    props.title = "Card"
    let created = decoded(props, changed: .title)
    view.update(created)

    props.radius = 8
    let updated = decoded(props, changed: .radius, previous: created)
    view.update(updated)

    #expect(view.diffs.count == 2)
    #expect(view.diffs[0].isInitial)
    #expect(!view.diffs[1].isInitial)
    #expect(view.diffs[1].changedNames == [.radius])
    #expect(view.diffs[1].oldValue(\.radius) == 4)
    #expect(view.props.title == "Card")
    #expect(view.props.radius == 8)
  }

  @Test
  func `first decoded props after the defaults change all props`() {
    view.update(nil)

    // The defaults aren't decoded props that the decoder knows about, so the first decoded props
    // can't be compared with them and all props count as changed.
    var props = NativeCardProps()
    props.title = "Card"
    view.update(decoded(props, changed: .title))

    #expect(view.diffs.count == 2)
    #expect(!view.diffs[1].isInitial)
    #expect(view.diffs[1].changedNames == [.title, .radius])
    #expect(view.props.title == "Card")
  }

  @Test
  func `the same decoded props are applied once`() {
    let created = decoded(NativeCardProps(), changed: [])
    view.update(created)
    view.update(created)

    #expect(view.diffs.count == 1)
  }

  @Test
  func `module registers its views by type name and as the default view`() throws {
    let appContext = AppContext()
    let holder = ModuleHolder(appContext: appContext, module: NativeCardsModule(appContext: appContext), name: nil)
    let viewType = try #require(holder.nativeViewTypes["NativeCardView"])

    #expect(holder.nativeViewTypes.keys.sorted() == [DEFAULT_MODULE_VIEW, "NativeCardView"])
    #expect(ObjectIdentifier(viewType) == ObjectIdentifier(NativeCardView.self))
    #expect(viewType.propNames == ["title", "radius"])
    #expect(viewType.eventNames == ["onTap"])
  }

  @Test
  func `module registers a view under the name from the macro argument`() throws {
    let appContext = AppContext()
    let holder = ModuleHolder(appContext: appContext, module: RenamedCardsModule(appContext: appContext), name: nil)
    let viewType = try #require(holder.nativeViewTypes["FancyCard"])

    #expect(holder.nativeViewTypes.keys.sorted() == [DEFAULT_MODULE_VIEW, "FancyCard"])
    #expect(ObjectIdentifier(viewType) == ObjectIdentifier(RenamedCardView.self))
  }

  @Test
  func `module skips a view with the name of another view`() throws {
    let appContext = AppContext()
    let holder = ModuleHolder(appContext: appContext, module: MarkersModule(appContext: appContext), name: nil)
    let viewType = try #require(holder.nativeViewTypes["MarkerView"])

    #expect(holder.nativeViewTypes.keys.sorted() == [DEFAULT_MODULE_VIEW, "MarkerView"])
    #expect(ObjectIdentifier(viewType) == ObjectIdentifier(First.MarkerView.self))
  }

  @Test
  func `module skips a view with the name of a view in its definition`() {
    let appContext = AppContext()
    let holder = ModuleHolder(appContext: appContext, module: MixedCardsModule(appContext: appContext), name: nil)

    // The definition's view is also the default view.
    #expect(holder.nativeViewTypes.keys.sorted() == ["OtherCardView"])
    #expect(holder.definition.views.keys.sorted() == [DEFAULT_MODULE_VIEW, "NativeCardView"])
  }

  @Test
  func `registered component is the view class and applies the props`() throws {
    let componentName = ExpoFabricView.componentName(moduleName: "NativeViewTests", viewName: "RegisteredCardView")
    ExpoNativeView.registerComponent(RegisteredCardView.self, componentName: componentName)

    #expect(EXTestNewComponentDescriptor(viewClass: RegisteredCardView.self).componentName == componentName)
    #expect(NSClassFromString(componentName) == nil)

    // `RCTComponentViewFactory` creates the views with `+new`.
    let object = (RegisteredCardView.self as AnyObject).perform(NSSelectorFromString("new"))?.takeRetainedValue()
    let view = try #require(object as? RegisteredCardView)
    view.update(nil)

    #expect(view.diffs.count == 1)
  }

  @Test
  func `another view type with a registered component name isn't registered`() {
    let componentName = ExpoFabricView.componentName(moduleName: "NativeViewTests", viewName: "SharedName")
    ExpoNativeView.registerComponent(FirstSharedNameView.self, componentName: componentName)
    ExpoNativeView.registerComponent(SecondSharedNameView.self, componentName: componentName)

    #expect(EXTestNewComponentDescriptor(viewClass: FirstSharedNameView.self).componentName == componentName)
    #expect(EXTestNewComponentDescriptor(viewClass: SecondSharedNameView.self).componentName != componentName)
    #expect(NSClassFromString(componentName) == nil)
  }

  @Test
  func `named view of a module is its class and the default view is a subclass`() throws {
    let appContext = AppContext()
    appContext.registerNativeModules(provider: DefaultCardsModulesProvider())

    let namedComponentName = ExpoFabricView.componentName(moduleName: "DefaultCards", viewName: "DefaultCardView")
    let defaultComponentName = ExpoFabricView.componentName(moduleName: "DefaultCards", viewName: DEFAULT_MODULE_VIEW)
    #expect(EXTestNewComponentDescriptor(viewClass: DefaultCardView.self).componentName == namedComponentName)
    let subclass: AnyClass = try #require(NSClassFromString(defaultComponentName))
    #expect(class_getSuperclass(subclass) == DefaultCardView.self)
  }

  @Test
  func `view type with a second component name gets a subclass named after it`() throws {
    let moduleComponentName = ExpoFabricView.componentName(moduleName: "NativeViewTests", viewName: "TwoNamesCardView")
    let packageComponentName = ExpoNativeView.packageComponentName(packageName: "native-view-tests", viewName: "TwoNamesCardView")
    ExpoNativeView.registerComponent(TwoNamesCardView.self, componentName: moduleComponentName)
    ExpoNativeView.registerComponent(TwoNamesCardView.self, componentName: packageComponentName)

    #expect(EXTestNewComponentDescriptor(viewClass: TwoNamesCardView.self).componentName == moduleComponentName)
    let subclass: AnyClass = try #require(NSClassFromString(packageComponentName))
    #expect(class_getSuperclass(subclass) == TwoNamesCardView.self)
    #expect(EXTestNewComponentDescriptor(viewClass: subclass).componentName == packageComponentName)
  }

  @Test
  func `package component name is a valid class name`() {
    #expect(ExpoNativeView.packageComponentName(packageName: "expo-blur", viewName: "ExpoBlurView") == "expo_blur_ExpoBlurView")
    #expect(ExpoNativeView.packageComponentName(packageName: "@expo/ui", viewName: "Host") == "expo_ui_Host")
    #expect(ExpoNativeView.packageComponentName(packageName: "$local", viewName: "MyView") == "_local_MyView")
    #expect(ExpoNativeView.packageComponentName(packageName: "my.pkg", viewName: "View") == "my_pkg_View")
  }

  @Test
  func `view of a package is registered under the package component name`() {
    let componentName = ExpoNativeView.packageComponentName(packageName: "native-view-tests", viewName: "PackageCardView")
    ExpoNativeView.registerComponent(PackageCardView.self, componentName: componentName)

    #expect(EXTestNewComponentDescriptor(viewClass: PackageCardView.self).componentName == componentName)
  }
}

/// Reads the view configs that `requireNativeView` gets from native.
@Suite
@JavaScriptActor
struct NativeViewConfigTests {
  let appContext: AppContext
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(moduleType: NativeCardsModule.self, name: nil)
  }

  @Test
  func `view config has the props and events of the view`() throws {
    for viewName in ["'NativeCardView'", "undefined"] {
      let config = "expo.getViewConfig('NativeCards', \(viewName))"

      // Sorted, because native builds the attributes from a dictionary, which has no order.
      #expect(try runtime.eval("Object.keys(\(config).validAttributes).sort().join()").asString() == "radius,title")
      #expect(
        try runtime.eval("JSON.stringify(\(config).directEventTypes)").asString()
          == #"{"topTap":{"registrationName":"onTap"}}"#
      )
    }
  }

  @Test
  func `view config of an unknown view is null`() throws {
    #expect(try runtime.eval("expo.getViewConfig('NativeCards', 'UnknownView')").isNull())
  }
}

/// Creates the React components of `@ExpoView` views through the module object, with a stub factory in place of
/// the one that expo-modules-core's JS installs.
@Suite
@JavaScriptActor
struct NativeViewComponentTests {
  let appContext: AppContext
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() throws {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(moduleType: NativeCardsModule.self, name: nil)
    appContext.moduleRegistry.register(moduleType: CollidingCardsModule.self, name: nil)
    try runtime.eval(
      """
      configs = [];
      expo.__createNativeViewComponent = (name, displayName, validAttributes, directEventTypes) => {
        configs.push({ name, displayName, validAttributes, directEventTypes });
        return function NativeView() {};
      };
      """
    )
  }

  @Test
  func `module object has a lazy getter for each view`() throws {
    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(expo.modules.NativeCards, 'NativeCardView')").asObject()

    let isGetter = descriptor.getProperty("get").isFunction()
    #expect(isGetter)
    #expect(try descriptor.getProperty("enumerable").asBool() == true)
    #expect(try descriptor.getProperty("configurable").asBool() == true)
    #expect(try runtime.eval("configs.length").asInt() == 0)
  }

  @Test
  func `reading a view creates its component once`() throws {
    #expect(try runtime.eval("expo.modules.NativeCards.NativeCardView === expo.modules.NativeCards.NativeCardView").asBool())
    #expect(try runtime.eval("configs.length").asInt() == 1)

    let config = try runtime.eval("configs[0]").asObject()
    #expect(try config.getProperty("name").asString() == "ViewManagerAdapter_NativeCards_NativeCardView")
    #expect(try config.getProperty("displayName").asString() == "NativeCardView")
    #expect(try runtime.eval("JSON.stringify(configs[0].validAttributes)").asString() == #"{"title":true,"radius":true}"#)
    #expect(try runtime.eval("JSON.stringify(configs[0].directEventTypes)").asString() == #"{"topTap":{"registrationName":"onTap"}}"#)

    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(expo.modules.NativeCards, 'NativeCardView')").asObject()
    let isComponent = descriptor.getProperty("value").isFunction()
    #expect(isComponent)
    #expect(try descriptor.getProperty("enumerable").asBool() == true)
    #expect(try descriptor.getProperty("writable").asBool() == false)
  }

  @Test
  func `default view is a separate non-enumerable component`() throws {
    let property = ModuleHolder.defaultViewPropertyName

    #expect(try runtime.eval("Object.keys(expo.modules.NativeCards).includes('\(property)')").asBool() == false)
    #expect(try runtime.eval("typeof expo.modules.NativeCards.\(property)").asString() == "function")
    #expect(try runtime.eval("expo.modules.NativeCards.\(property) !== expo.modules.NativeCards.NativeCardView").asBool())
    #expect(try runtime.eval("configs[0].name").asString() == "ViewManagerAdapter_NativeCards")
    #expect(try runtime.eval("configs[0].displayName").asString() == "NativeCardView")
  }

  @Test
  func `view does not replace a module property with the same name`() throws {
    #expect(try runtime.eval("expo.modules.CollidingCards.NativeCardView").asString() == "constant")
    #expect(try runtime.eval("configs.length").asInt() == 0)
  }

  @Test
  func `reading a view without the factory throws`() throws {
    try runtime.eval("delete expo.__createNativeViewComponent")

    #expect(throws: (any Error).self) {
      try runtime.eval("expo.modules.NativeCards.NativeCardView")
    }
    // The getter stays, so a later read can create the component.
    try runtime.eval("expo.__createNativeViewComponent = () => function NativeView() {}")
    #expect(try runtime.eval("typeof expo.modules.NativeCards.NativeCardView").asString() == "function")
  }
}

/// Creates the React components of the `@ExpoView` views that packages export, with a stub factory in place of
/// the one that expo-modules-core's JS installs.
@Suite
@JavaScriptActor
struct PackageViewComponentTests {
  let appContext: AppContext
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() throws {
    appContext = AppContext.create()
    appContext.packageRegistry.register(views: [NativeCardView.self], inPackage: "@expo/cards")
    // `OtherCardView` has the same name as the module, so the module wins.
    appContext.packageRegistry.register(
      holder: mockModuleHolder(appContext) {
        Name("OtherCardView")
      },
      inPackage: "other-cards"
    )
    appContext.packageRegistry.register(views: [OtherCardView.self], inPackage: "other-cards")
    appContext.packageRegistry.register(views: [RenamedCardView.self], inPackage: "fancy-cards")
    try runtime.eval(
      """
      configs = [];
      expo.__createNativeViewComponent = (name, displayName, validAttributes, directEventTypes) => {
        configs.push({ name, displayName, validAttributes, directEventTypes });
        return function NativeView() {};
      };
      """
    )
  }

  @Test
  func `package lists its views without creating them`() throws {
    #expect(try runtime.eval("Object.keys(expo.packages['@expo/cards']).join(',')").asString() == "NativeCardView")
    #expect(try runtime.eval("configs.length").asInt() == 0)
  }

  @Test
  func `reading a view creates its component once`() throws {
    #expect(
      try runtime.eval("expo.packages['@expo/cards'].NativeCardView === expo.packages['@expo/cards'].NativeCardView")
        .asBool()
    )
    #expect(try runtime.eval("configs.length").asInt() == 1)

    let config = try runtime.eval("configs[0]").asObject()
    #expect(try config.getProperty("name").asString() == "expo_cards_NativeCardView")
    #expect(try config.getProperty("displayName").asString() == "NativeCardView")
    #expect(try runtime.eval("JSON.stringify(configs[0].validAttributes)").asString() == #"{"title":true,"radius":true}"#)
    #expect(try runtime.eval("JSON.stringify(configs[0].directEventTypes)").asString() == #"{"topTap":{"registrationName":"onTap"}}"#)
  }

  @Test
  func `package exports a view under the name from the macro argument`() throws {
    #expect(try runtime.eval("Object.keys(expo.packages['fancy-cards']).join(',')").asString() == "FancyCard")
    #expect(try runtime.eval("typeof expo.packages['fancy-cards'].FancyCard").asString() == "function")

    let config = try runtime.eval("configs[0]").asObject()
    #expect(try config.getProperty("name").asString() == "fancy_cards_FancyCard")
    #expect(try config.getProperty("displayName").asString() == "FancyCard")
  }

  @Test
  func `module takes precedence over a view with the same name`() throws {
    #expect(try runtime.eval("typeof expo.packages['other-cards'].OtherCardView").asString() == "object")
    #expect(try runtime.eval("Object.keys(expo.packages['other-cards']).join(',')").asString() == "OtherCardView")
    #expect(try runtime.eval("configs.length").asInt() == 0)
  }

  @Test
  func `view is undefined without the factory`() throws {
    try runtime.eval("delete expo.__createNativeViewComponent")

    #expect(try runtime.eval("expo.packages['@expo/cards'].NativeCardView === undefined").asBool())
  }

  @Test
  func `app context registers the views of packages`() {
    let views = appContext.packageRegistry.views.map { "\($0.packageName) \(unqualifiedTypeName($0.viewType))" }
    #expect(views.sorted() == ["@expo/cards NativeCardView", "fancy-cards RenamedCardView", "other-cards OtherCardView"])
  }
}

// MARK: - View functions

@ExpoView<NativeCardProps>
private final class FunctionsCardView: ExpoNativeView {
  private(set) var flips: [Bool] = []

  @JS func flip(animated: Bool) {
    flips.append(animated)
  }

  @JS func currentTitle() async -> String {
    return props.title
  }

  // The view sets it on the main thread, and JavaScript reads and writes it on the JavaScript thread.
  @JS nonisolated var position = 0.0

  // Only JavaScript uses it, so it needs no lock.
  @JS @JavaScriptActor var note = ""

  @JS var summary: String {
    return "\(note) at \(position)"
  }

  // It runs synchronously on the JavaScript thread, so it can read the property that the view keeps in a mutex.
  @JS nonisolated func currentPosition() -> Double {
    return position
  }

  // It runs synchronously on the JavaScript thread too, so it can use the state that only JavaScript uses and the
  // runtime.
  @JS @JavaScriptActor func details(in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptObject {
    let details = runtime.createObject()
    try details.setProperty("note", encoding: note)
    return details
  }

  // It returns a promise. The binding calls it from the JavaScript thread, without the main actor.
  @JS nonisolated func waitForPosition() async -> Double {
    return position
  }
}

@ExpoModule("FunctionsCards", views: [FunctionsCardView.self])
private final class FunctionsCardsModule: Module {
  @JS func flipCard(_ card: NativeViewReference<FunctionsCardView>) async throws {
    try await card.call { view in
      view.flip(animated: false)
    }
  }
}

/// A value that can't be copied, as a body of `NativeViewReference` can return.
private struct NoncopyableTag: ~Copyable, Sendable {
  let tag: Int
}

/// Keeps the main thread busy from its initialization until `release()`, or for 10 seconds.
private final class MainThreadBlocker: @unchecked Sendable {
  private let started = DispatchSemaphore(value: 0)
  private let released = DispatchSemaphore(value: 0)
  private let finished = DispatchSemaphore(value: 0)
  private var timedOut = false

  init() {
    // On the main thread, this would wait forever.
    dispatchPrecondition(condition: .notOnQueue(.main))
    DispatchQueue.main.async { [self] in
      started.signal()
      timedOut = released.wait(timeout: .now() + 10) == .timedOut
      finished.signal()
    }
    started.wait()
  }

  /// Releases the main thread, and returns whether it stayed busy until now.
  func release() -> Bool {
    released.signal()
    finished.wait()
    return !timedOut
  }
}

/// Calls the `@JS` functions of a view through the object that core passes to the component factory, with an
/// object that has `__nativeTag` in place of the host instance of a mounted view. A view mounts and unmounts when its
/// tag changes on the main thread, as Fabric sets it.
@Suite
@JavaScriptActor
struct ViewFunctionTests {
  let appContext: TestAppContext
  /// The view mounted with the tag 7.
  private let card: FunctionsCardView
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() async throws {
    let appContext = TestAppContext()
    self.appContext = appContext
    appContext.moduleRegistry.register(moduleType: FunctionsCardsModule.self, name: nil)
    appContext.moduleRegistry.register(moduleType: NativeCardsModule.self, name: nil)
    card = await MainActor.run {
      // The views get the app context that is mounting views when they're created.
      let previous = AppContext.mountingAppContext
      AppContext.mountingAppContext = appContext
      defer {
        AppContext.mountingAppContext = previous
      }
      let card = FunctionsCardView(frame: .zero)
      card.tag = 7
      // A mounted view of another type.
      NativeCardView(frame: .zero).tag = 9
      return card
    }
    let runtime = try appContext.runtime
    try await runtime.execute {
      try runtime.eval(
        """
        expo.__createNativeViewComponent = (name, displayName, validAttributes, directEventTypes, members) => {
          globalThis.members = members;
          return function NativeView() {};
        };
        """
      )
    }
  }

  /// Evaluates the source on the JavaScript thread and returns the string that it, or its promise, gives.
  private func evalString(_ source: String) async throws -> String {
    let runtime = try runtime
    let result = try await runtime.evalAsync(source).ref()
    return try await runtime.execute { try result.take().asString() }
  }

  @Test
  func `factory gets the members of a view that has them`() throws {
    let runtime = try runtime
    let names = try runtime.execute {
      try runtime.eval("expo.modules.FunctionsCards.FunctionsCardView, Object.keys(members).join(',')").asString()
    }
    let withoutFunctions = try runtime.execute {
      try runtime.eval("expo.modules.NativeCards.NativeCardView, members === undefined").asBool()
    }
    #expect(names == "flip,currentTitle,currentPosition,details,waitForPosition,position,note,summary")
    #expect(withoutFunctions)
  }

  @Test
  func `calls the function on the view with the tag of this`() async throws {
    let result = try await evalString(
      "expo.modules.FunctionsCards.FunctionsCardView, members.flip.call({ __nativeTag: 7 }, true).then(String)"
    )
    let flips = await MainActor.run { [card] in card.flips }
    #expect(result == "undefined")
    #expect(flips == [true])
  }

  @Test
  func `resolves with the result of an async function`() async throws {
    let title = try await evalString(
      "expo.modules.FunctionsCards.FunctionsCardView, members.currentTitle.call({ __nativeTag: 7 })"
    )
    #expect(title == "Untitled")
  }

  @Test
  func `rejects when this is not a view`() async throws {
    let message = try await evalString(
      "expo.modules.FunctionsCards.FunctionsCardView, members.flip(true).catch((error) => error.message)"
    )
    #expect(
      message.contains("Expected the native view 'FunctionsCardView', but got a value that isn't the ref of a view")
    )
  }

  @Test
  func `rejects a tag that isn't an integer`() async throws {
    let messages = try await evalString(
      """
      expo.modules.FunctionsCards.FunctionsCardView,
        Promise.all(
          [NaN, Infinity, 1e30, 7.5].map((tag) =>
            members.flip.call({ __nativeTag: tag }, true).catch((error) => error.message)
          )
        ).then((messages) => messages.join('|'))
      """
    )
    let parts = messages.split(separator: "|")
    #expect(parts.count == 4)
    for message in parts {
      #expect(message.contains("but got a value that isn't the ref of a view"))
    }
  }

  @Test
  func `rejects a tag of a view of another type`() async throws {
    let message = try await evalString(
      "expo.modules.FunctionsCards.FunctionsCardView, members.flip.call({ __nativeTag: 9 }, true).catch((error) => error.message)"
    )
    #expect(message.contains("Expected the native view 'FunctionsCardView', but got the ref of a 'NativeCardView' view (tag 9)"))
  }

  @Test
  func `rejects when no view has the tag`() async throws {
    let message = try await evalString(
      "expo.modules.FunctionsCards.FunctionsCardView, members.flip.call({ __nativeTag: 8 }, true).catch((error) => error.message)"
    )
    #expect(message.contains("Cannot find the native view 'FunctionsCardView' (tag 8) because it isn't mounted"))
  }

  @Test
  func `rejects a call after the view unmounts`() async throws {
    await MainActor.run { [card] in card.tag = 0 }
    let message = try await evalString(
      "expo.modules.FunctionsCards.FunctionsCardView, members.flip.call({ __nativeTag: 7 }, true).catch((error) => error.message)"
    )
    #expect(message.contains("Cannot find the native view 'FunctionsCardView' (tag 7) because it isn't mounted"))
  }

  @Test
  func `finds the mounted view on the JavaScript thread`() throws {
    let runtime = try runtime
    let found = try runtime.execute {
      let view = try NativeViewReference<FunctionsCardView>.decode(runtime.eval("({ __nativeTag: 7 })"), in: runtime)
      return try view.withMountedView { ObjectIdentifier($0) }
    }
    #expect(found == ObjectIdentifier(card))
  }

  @Test
  func `shares a nonisolated stored property between the view and JavaScript`() async throws {
    await MainActor.run { [card] in card.position = 42 }
    let runtime = try runtime
    let fromJavaScript = try await runtime.execute {
      try runtime.eval(
        """
        expo.modules.FunctionsCards.FunctionsCardView;
        globalThis.card = Object.setPrototypeOf({ __nativeTag: 7 }, members);
        card.position
        """
      ).asDouble()
    }
    try await runtime.execute {
      _ = try runtime.eval("card.position = 0.5")
    }
    let fromView = await MainActor.run { [card] in card.position }
    #expect(fromJavaScript == 42)
    #expect(fromView == 0.5)
  }

  @Test
  func `reads a computed property and writes a property that only JavaScript uses`() throws {
    let runtime = try runtime
    let summary = try runtime.execute {
      try runtime.eval(
        """
        expo.modules.FunctionsCards.FunctionsCardView;
        (() => {
          const card = Object.setPrototypeOf({ __nativeTag: 7 }, members);
          card.note = 'paused';
          return card.summary;
        })()
        """
      ).asString()
    }
    #expect(summary == "paused at 0.0")
    #expect(card.note == "paused")
  }

  @Test
  func `throws when JavaScript reads a property of an unmounted view`() async throws {
    await MainActor.run { [card] in card.tag = 0 }
    let runtime = try runtime
    let message = try await runtime.execute {
      try runtime.eval(
        """
        expo.modules.FunctionsCards.FunctionsCardView;
        (() => {
          try {
            return String(Object.setPrototypeOf({ __nativeTag: 7 }, members).position);
          } catch (error) {
            return error.message;
          }
        })()
        """
      ).asString()
    }
    #expect(message.contains("Cannot find the native view 'FunctionsCardView' (tag 7) because it isn't mounted"))
  }

  @Test
  func `finds the view again while a body runs`() throws {
    let runtime = try runtime
    let isSameView = try runtime.execute {
      let view = try NativeViewReference<FunctionsCardView>.decode(runtime.eval("({ __nativeTag: 7 })"), in: runtime)
      return try view.withMountedView { outer in
        try view.withMountedView { inner in outer === inner }
      }
    }
    #expect(isSameView)
  }

  @Test
  func `returns a noncopyable value from the body on the JavaScript thread`() throws {
    let runtime = try runtime
    let found = try runtime.execute {
      let view = try NativeViewReference<FunctionsCardView>.decode(runtime.eval("({ __nativeTag: 7 })"), in: runtime)
      let object = try view.withMountedView { _ in
        let object = runtime.createObject()
        object.setProperty("found", value: true)
        return object
      }
      return object.getProperty("found").getBool()
    }
    #expect(found)
  }

  @Test
  func `returns a noncopyable value from the body on the main actor`() async throws {
    let runtime = try runtime
    let view = try await runtime.execute {
      try NativeViewReference<FunctionsCardView>.decode(runtime.eval("({ __nativeTag: 7 })"), in: runtime)
    }
    let result = try await view.call { view in NoncopyableTag(tag: view.tag) }
    let tag = result.tag
    #expect(tag == 7)
  }

  @Test
  func `calls nonisolated and JavaScript actor functions synchronously`() async throws {
    await MainActor.run { [card] in card.position = 42 }
    let runtime = try runtime
    let result = try await runtime.execute {
      try runtime.eval(
        """
        expo.modules.FunctionsCards.FunctionsCardView;
        (() => {
          const card = Object.setPrototypeOf({ __nativeTag: 7 }, members);
          card.note = 'paused';
          return `${card.currentPosition()} ${card.details().note}`;
        })()
        """
      ).asString()
    }
    #expect(result == "42 paused")
  }

  @Test
  func `throws when JavaScript calls a nonisolated function of an unmounted view`() async throws {
    await MainActor.run { [card] in card.tag = 0 }
    let runtime = try runtime
    let message = try await runtime.execute {
      try runtime.eval(
        """
        expo.modules.FunctionsCards.FunctionsCardView;
        (() => {
          try {
            return String(members.currentPosition.call({ __nativeTag: 7 }));
          } catch (error) {
            return error.message;
          }
        })()
        """
      ).asString()
    }
    #expect(message.contains("Cannot find the native view 'FunctionsCardView' (tag 7) because it isn't mounted"))
  }

  @Test
  func `resolves a nonisolated async function while the main thread is busy`() async throws {
    await MainActor.run { [card] in card.position = 42 }
    // A detached task never runs on the main thread. This test can, since the JavaScript actor runs a job on the
    // thread that enqueues it.
    let blocker = await Task.detached { MainThreadBlocker() }.value
    let position: String
    do {
      position = try await evalString(
        "expo.modules.FunctionsCards.FunctionsCardView, members.waitForPosition.call({ __nativeTag: 7 }).then(String)"
      )
    } catch {
      _ = blocker.release()
      throw error
    }
    #expect(blocker.release())
    #expect(position == "42")
  }

  @Test
  func `module function takes a view as an argument`() async throws {
    let result = try await evalString("expo.modules.FunctionsCards.flipCard({ __nativeTag: 7 }).then(String)")
    let flips = await MainActor.run { [card] in card.flips }
    #expect(result == "undefined")
    #expect(flips == [false])
  }
}
