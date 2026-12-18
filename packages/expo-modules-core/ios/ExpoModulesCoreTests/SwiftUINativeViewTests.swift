// Copyright 2026-present 650 Industries. All rights reserved.

import Combine
import ExpoModulesJSI
import ExpoModulesTestCore
import SwiftUI
import Testing

@testable import ExpoModulesCore

@ViewProps
private struct SwiftUICardProps {
  var title = "Untitled"
  var showsChildren = true
  var onTap: () -> Void
}

@ExpoView<SwiftUICardProps>
private struct SwiftUICardView: View {
  var body: some View {
    VStack {
      Text(props.title)
      if props.showsChildren {
        children
      }
    }
  }
}

@ExpoView<SwiftUICardProps>("FancySwiftUICard")
private struct RenamedSwiftUICardView: View {
  var body: some View {
    EmptyView()
  }
}

@ExpoView<SwiftUICardProps>
private struct AppContextReadingView: View {
  var body: some View {
    Text(appContext == nil ? "No app context" : "App context")
  }
}

@ExpoModule("SwiftUICards", views: [SwiftUICardView.self])
private final class SwiftUICardsModule: Module {}

private final class V1ParentProps: ExpoSwiftUI.ViewProps {}

private struct V1ParentView: ExpoSwiftUI.View {
  @ObservedObject var props: V1ParentProps

  var body: some SwiftUI.View {
    VStack {
      Children()
    }
  }
}

private final class V1SlotProps: ExpoSwiftUI.ViewProps {
  @Field var name: String = ""
}

private struct V1SlotView: ExpoSwiftUI.View {
  @ObservedObject var props: V1SlotProps

  var body: some SwiftUI.View {
    Children()
  }
}

@ExpoView<SwiftUICardProps>
private struct V2SlotParentView: View {
  var body: some View {
    if let slot = children.compactMap({ $0.as(V1SlotView.self) }).first(where: { $0.props.name == "content" }) {
      slot
    }
  }
}

@MainActor
private final class ObservedTitleRecorder {
  var titles: [String] = []
}

private struct ObservedCardWrapperView: View {
  @ObservedChild var card: NativeChild<SwiftUICardView>
  let recorder: ObservedTitleRecorder

  var body: some View {
    let title = card.props.title
    recorder.titles.append(title)
    return VStack {
      Text(title)
      card.children
    }
  }
}

@available(iOS 18.0, macOS 15.0, tvOS 18.0, *)
private struct ObservedCardTab: SwiftUI.TabContent {
  @ObservedChild var card: NativeChild<SwiftUICardView>
  let recorder: ObservedTitleRecorder

  var body: some SwiftUI.TabContent<String> {
    let title = card.props.title
    recorder.titles.append(title)
    return SwiftUI.Tab(title, systemImage: "star", value: "card") {
      card
    }
  }
}

@available(iOS 18.0, macOS 15.0, tvOS 18.0, *)
private struct ObservedCardTabHostView: View {
  let card: NativeChild<SwiftUICardView>
  let recorder: ObservedTitleRecorder
  @State private var selection = "card"

  var body: some View {
    SwiftUI.TabView(selection: $selection) {
      ObservedCardTab(card: card, recorder: recorder)
    }
  }
}

/// Records the events in place of the event emitter of a component view.
private final class RecordingEventEmitter: NSObject, ViewEventEmitting {
  nonisolated(unsafe) var eventNames: [String] = []

  nonisolated func dispatchEvent(_ name: String, encodePayload: ViewEventPayloadEncoder?) {
    eventNames.append(name)
  }
}

private extension SwiftUINativeView {
  /// Applies decoded props the way `ExpoSwiftUIViewObjC` does in `finalizeUpdates:`, as an unretained pointer.
  func update(_ decodedProps: AnyObject?) {
    withExtendedLifetime(decodedProps) {
      updateDecodedProps(decodedProps.map { UnsafeRawPointer(Unmanaged.passUnretained($0).toOpaque()) })
    }
  }
}

/// Mounts SwiftUI views of Expo Modules v2 the way Fabric does, through their component views.
@MainActor
@Suite
struct SwiftUINativeViewTests {
  private let view: SwiftUINativeView<SwiftUICardView>

  // An initial value of `view` would be created off the main thread, but Fabric creates component views on it.
  init() {
    view = SwiftUINativeView<SwiftUICardView>()
  }

  private func decoded(
    _ props: SwiftUICardProps,
    changed: SwiftUICardProps.PropSet,
    previous: DecodedViewProps<SwiftUICardProps>? = nil
  ) -> DecodedViewProps<SwiftUICardProps> {
    return DecodedViewProps(props: props, changedProps: changed, previous: previous)
  }

  /// The view struct that the component view renders now.
  private func content(of view: SwiftUINativeView<SwiftUICardView>) -> SwiftUICardView {
    return NativeChild(model: view.model).content
  }

  private func render(_ window: UIWindow) async throws {
    window.layoutIfNeeded()
    try await Task.sleep(nanoseconds: 100_000_000)
    window.layoutIfNeeded()
  }

  /// Passes a component view the way Fabric does, as a `UIView`, although it's an `NSObject`.
  private func componentView(_ view: ExpoSwiftUIViewObjC) -> UIView {
    return unsafeBitCast(view, to: UIView.self)
  }

  /// Creates a component view the way `RCTComponentViewFactory` does, with `+new`.
  private func newComponentView(of viewClass: AnyClass) throws -> AnyObject {
    let view = (viewClass as AnyObject).perform(NSSelectorFromString("new"))?.takeRetainedValue()
    return try #require(view)
  }

  /// Creates a component view the way Fabric does while the given app context mounts the components of a surface.
  private func newComponentView<Content: AnyNativeSwiftUIView>(
    of type: Content.Type,
    mountedBy appContext: AppContext
  ) throws -> SwiftUINativeView<Content> {
    let observer = SurfacePresenterObserver(appContext: appContext)
    observer.willMountComponents(withRootTag: 1)
    defer {
      observer.didMountComponents(withRootTag: 1)
    }
    let view = try newComponentView(of: SwiftUINativeView<Content>.self)
    return try #require(view as? SwiftUINativeView<Content>)
  }

  /// Loads the app defines that the `expo` package loads when the app starts. `EXAppDefines` loads them only once, so
  /// its private `_unload` resets them first.
  private func reloadAppDefines(_ defines: [AnyHashable: Any]) {
    EXAppDefines.perform(NSSelectorFromString("_unload"))
    EXAppDefines.load(defines)
  }

  @Test
  func `registers the component view class`() throws {
    let componentName = "swiftui_native_view_tests_SwiftUICardView"
    ExpoNativeView.registerComponent(SwiftUICardView.self, componentName: componentName)

    let viewClass: AnyClass = SwiftUICardView._componentViewBaseClass
    #expect(EXTestNewComponentDescriptor(viewClass: viewClass).componentName == componentName)
    #expect(try newComponentView(of: viewClass) is any ExpoSwiftUI.AnyChild)
  }

  // The test has no suspension point, so the other tests on the main actor don't see the defines that it loads. When
  // no defines were loaded before, it leaves empty defines, which also give the release class.
  @Test
  func `debug builds register the component view class of debug builds`() {
    let previousDefines = EXAppDefines.getAllDefines()
    defer {
      reloadAppDefines(previousDefines)
    }

    reloadAppDefines(["APP_RCT_DEV": true])
    #expect(SwiftUICardView._componentViewBaseClass == SwiftUINativeViewDev<SwiftUICardView>.self)

    reloadAppDefines(["APP_RCT_DEV": false])
    #expect(SwiftUICardView._componentViewBaseClass == SwiftUINativeView<SwiftUICardView>.self)
  }

  @Test
  func `component view that Fabric creates takes props and children`() throws {
    let componentView = try newComponentView(of: SwiftUINativeView<SwiftUICardView>.self)
    let view = try #require(componentView as? SwiftUINativeView<SwiftUICardView>)
    let child = try #require(componentView as? any ExpoSwiftUI.AnyChild)
    var props = SwiftUICardProps()
    props.title = "Card"

    view.update(decoded(props, changed: .title))
    view.mountChildComponentView(UIView(), index: 0)

    #expect(view.model.props.title == "Card")
    #expect(view.model.children.count == 1)
    #expect(child.id == ObjectIdentifier(view))
  }

  @Test
  func `component view of a debug build takes props and children`() throws {
    let componentView = try newComponentView(of: SwiftUINativeViewDev<SwiftUICardView>.self)
    let view = try #require(componentView as? SwiftUINativeViewDev<SwiftUICardView>)
    let child = try #require(componentView as? any ExpoSwiftUI.AnyChild)
    var props = SwiftUICardProps()
    props.title = "Card"

    let decodedProps = decoded(props, changed: .title)
    withExtendedLifetime(decodedProps) {
      view.updateDecodedProps(UnsafeRawPointer(Unmanaged.passUnretained(decodedProps).toOpaque()))
    }
    view.mountChildComponentView(UIView(), index: 0)

    #expect(view.isHidden)
    #expect(view.model.props.title == "Card")
    #expect(view.model.children.count == 1)
    #expect(child.id == ObjectIdentifier(view))
    #expect(child.uiView == nil)
  }

  @Test
  func `module lists the SwiftUI view with its props and events`() throws {
    let viewTypes = SwiftUICardsModule._viewTypes
    #expect(viewTypes.count == 1)
    let viewType = try #require(viewTypes.first)
    #expect(viewType._jsName == "SwiftUICardView")
    #expect(viewType.propNames == ["title", "showsChildren"])
    #expect(viewType.eventNames == ["onTap"])
    #expect(RenamedSwiftUICardView._jsName == "FancySwiftUICard")
  }

  @Test
  func `view struct gets the mounted props`() {
    var props = SwiftUICardProps()
    props.title = "Card"
    view.update(decoded(props, changed: .title))

    #expect(content(of: view).props.title == "Card")
  }

  @Test
  func `view struct gets the defaults when React sets no props`() {
    view.update(nil)

    #expect(content(of: view).props.title == "Untitled")
    #expect(view.model.decodedProps != nil)
  }

  @Test
  func `only new props notify SwiftUI`() {
    var notifications = 0
    let subscription = view.model.objectWillChange.sink { notifications += 1 }
    var props = SwiftUICardProps()
    props.title = "Card"
    let created = decoded(props, changed: .title)

    view.update(created)
    view.update(created)
    view.update(nil)

    #expect(notifications == 1)
    withExtendedLifetime(subscription) {}
  }

  @Test
  func `event props dispatch through the component view`() {
    let emitter = RecordingEventEmitter()
    let model = SwiftUINativeViewModel<SwiftUICardView>()
    model.apply(nil, eventEmitter: emitter)

    model.props.onTap()

    #expect(emitter.eventNames == ["onTap"])
  }

  @Test
  func `mounts and unmounts children`() {
    let uiView = UIView()
    let swiftUIView = SwiftUINativeView<SwiftUICardView>()

    view.mountChildComponentView(uiView, index: 0)
    view.mountChildComponentView(componentView(swiftUIView), index: 1)

    #expect(content(of: view).children.count == 2)
    #expect((content(of: view).children[0].base as? ExpoSwiftUI.UIViewHost)?.view === uiView)
    #expect(content(of: view).children[1].base as AnyObject === swiftUIView)

    view.unmountChildComponentView(uiView, index: 0)

    #expect(content(of: view).children.count == 1)
    #expect(content(of: view).children[0].base as AnyObject === swiftUIView)
  }

  @Test
  func `parent finds a child by its type`() {
    let cardView = SwiftUINativeView<SwiftUICardView>()
    let renamedView = SwiftUINativeView<RenamedSwiftUICardView>()
    var props = SwiftUICardProps()
    props.title = "Child"
    cardView.update(decoded(props, changed: .title))

    view.mountChildComponentView(UIView(), index: 0)
    view.mountChildComponentView(componentView(renamedView), index: 1)
    view.mountChildComponentView(componentView(cardView), index: 2)
    let children = content(of: view).children

    let cards = children.compactMap { $0.as(SwiftUICardView.self) }
    #expect(cards.count == 1)
    #expect(cards.first?.props.title == "Child")
    #expect(children[0].as(SwiftUICardView.self) == nil)
    #expect(children[1].as(RenamedSwiftUICardView.self) != nil)
  }

  // The views of `ExpoSwiftUI.View` find a v2 child through `AnyChild`.
  @Test
  func `component view is found by the type of its view struct`() throws {
    let componentView = try newComponentView(of: SwiftUINativeView<SwiftUICardView>.self)
    let child = try #require(componentView as? any ExpoSwiftUI.AnyChild)

    #expect(child.as(SwiftUICardView.self) != nil)
    #expect(child.as(RenamedSwiftUICardView.self) == nil)
  }

  @Test
  func `child of a known type gives its current props and children`() {
    let cardView = SwiftUINativeView<SwiftUICardView>()
    view.mountChildComponentView(componentView(cardView), index: 0)
    let card = content(of: view).children[0].as(SwiftUICardView.self)

    var props = SwiftUICardProps()
    props.title = "Updated"
    cardView.update(decoded(props, changed: .title))
    cardView.mountChildComponentView(UIView(), index: 0)

    #expect(card?.props.title == "Updated")
    #expect(card?.children.count == 1)
    #expect(card?.content.props.title == "Updated")
  }

  @Test
  func `children keep their identity when the props change`() {
    let cardView = SwiftUINativeView<SwiftUICardView>()
    view.mountChildComponentView(UIView(), index: 0)
    view.mountChildComponentView(componentView(cardView), index: 1)
    let ids = content(of: view).children.map(\.id)

    var props = SwiftUICardProps()
    props.title = "Updated"
    cardView.update(decoded(props, changed: .title))
    view.update(decoded(props, changed: .title))

    #expect(content(of: view).children.map(\.id) == ids)
    #expect(ids[0] != ids[1])
  }

  @Test
  func `renders the children that the props show`() async throws {
    let hostedView = UIView()
    view.update(nil)
    view.mountChildComponentView(hostedView, index: 0)

    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
    window.rootViewController = UIHostingController(rootView: view.body)
    window.makeKeyAndVisible()
    try await render(window)
    #expect(hostedView.window === window)

    var props = SwiftUICardProps()
    props.showsChildren = false
    view.update(decoded(props, changed: .showsChildren))
    try await render(window)

    #expect(hostedView.window == nil)
  }

  // A parent can call a method of the view struct outside of rendering, so the struct itself holds the app context.
  @Test
  func `view struct gets the app context of its component view`() throws {
    let appContext = AppContext()
    let view = try newComponentView(of: AppContextReadingView.self, mountedBy: appContext)

    #expect(NativeChild(model: view.model).content.appContext === appContext)
  }

  @Test
  func `rendered view doesn't keep its app context alive`() async throws {
    weak var weakAppContext: AppContext?
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
    var view: SwiftUINativeView<AppContextReadingView>?

    do {
      let appContext = AppContext()
      weakAppContext = appContext
      view = try newComponentView(of: AppContextReadingView.self, mountedBy: appContext)
      view?.update(nil)
      window.rootViewController = UIHostingController(rootView: try #require(view).body)
      window.makeKeyAndVisible()
      try await render(window)
    }
    try await render(window)

    #expect(weakAppContext == nil)
    withExtendedLifetime(view) {}
  }

  @Test
  func `v1 SwiftUI view renders a v2 child`() async throws {
    let hostedView = UIView()
    view.update(nil)
    view.mountChildComponentView(hostedView, index: 0)

    // What `virtualViewMountChild` does for a SwiftUI child of a v1 view.
    let parentProps = V1ParentProps()
    let child = try #require(view as AnyObject as? (any ExpoSwiftUI.AnyChild))
    parentProps.children = [child]

    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
    window.rootViewController = UIHostingController(rootView: V1ParentView(props: parentProps))
    window.makeKeyAndVisible()
    try await render(window)

    #expect(hostedView.window === window)
  }

  @Test
  func `parent finds a v1 child by its type`() {
    let appContext = AppContext()
    let cardView = SwiftUINativeView<SwiftUICardView>()
    let slotProps = V1SlotProps()
    slotProps.name = "label"
    let slotView = ExpoSwiftUI.SwiftUIVirtualView(
      viewType: V1SlotView.self,
      props: slotProps,
      viewDefinition: nil,
      appContext: appContext
    )
    let devSlotProps = V1SlotProps()
    devSlotProps.name = "icon"
    let devSlotView = ExpoSwiftUI.SwiftUIVirtualViewDev(
      viewType: V1SlotView.self,
      props: devSlotProps,
      viewDefinition: nil,
      appContext: appContext
    )

    view.mountChildComponentView(UIView(), index: 0)
    view.mountChildComponentView(componentView(cardView), index: 1)
    view.mountChildComponentView(unsafeBitCast(slotView, to: UIView.self), index: 2)
    view.mountChildComponentView(devSlotView, index: 3)
    let children = content(of: view).children

    #expect(children[0].as(V1SlotView.self) == nil)
    #expect(children[1].as(V1SlotView.self) == nil)
    #expect(children[2].as(V1SlotView.self)?.props.name == "label")
    #expect(children[2].as(V1ParentView.self) == nil)
    #expect(children[3].as(V1SlotView.self)?.props.name == "icon")
  }

  @Test
  func `v2 SwiftUI view renders a found v1 child and follows its children`() async throws {
    let appContext = AppContext()
    let parentView = SwiftUINativeView<V2SlotParentView>()
    let slotProps = V1SlotProps()
    slotProps.name = "content"
    let slotView = ExpoSwiftUI.SwiftUIVirtualView(
      viewType: V1SlotView.self,
      props: slotProps,
      viewDefinition: nil,
      appContext: appContext
    )
    let hostedView = UIView()

    parentView.update(nil)
    parentView.mountChildComponentView(unsafeBitCast(slotView, to: UIView.self), index: 0)

    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
    window.rootViewController = UIHostingController(rootView: parentView.body)
    window.makeKeyAndVisible()
    try await render(window)
    #expect(hostedView.window == nil)

    slotView.mountChildComponentView(hostedView, index: 0)
    try await render(window)
    #expect(hostedView.window === window)

    slotView.unmountChildComponentView(hostedView, index: 0)
    try await render(window)
    #expect(hostedView.window == nil)
  }

  @Test
  func `observed child updates a parent view when its props or children change`() async throws {
    let cardView = SwiftUINativeView<SwiftUICardView>()
    var initialProps = SwiftUICardProps()
    initialProps.title = "Initial"
    cardView.update(decoded(initialProps, changed: .title))

    view.update(nil)
    view.mountChildComponentView(componentView(cardView), index: 0)
    let card = try #require(content(of: view).children.first?.as(SwiftUICardView.self))
    let recorder = ObservedTitleRecorder()

    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
    window.rootViewController = UIHostingController(
      rootView: ObservedCardWrapperView(card: card, recorder: recorder)
    )
    window.makeKeyAndVisible()
    try await render(window)
    #expect(recorder.titles.last == "Initial")

    var updatedProps = SwiftUICardProps()
    updatedProps.title = "Updated"
    cardView.update(decoded(updatedProps, changed: .title))
    try await render(window)
    #expect(recorder.titles.last == "Updated")

    let hostedView = UIView()
    cardView.mountChildComponentView(hostedView, index: 0)
    try await render(window)
    #expect(hostedView.window === window)

    cardView.unmountChildComponentView(hostedView, index: 0)
    try await render(window)
    #expect(hostedView.window == nil)
  }

  @Test
  func `observed child updates a TabContent when its props change`() async throws {
    guard #available(iOS 18.0, macOS 15.0, tvOS 18.0, *) else {
      return
    }
    let cardView = SwiftUINativeView<SwiftUICardView>()
    var initialProps = SwiftUICardProps()
    initialProps.title = "Inbox"
    cardView.update(decoded(initialProps, changed: .title))

    view.update(nil)
    view.mountChildComponentView(componentView(cardView), index: 0)
    let card = try #require(content(of: view).children.first?.as(SwiftUICardView.self))
    let recorder = ObservedTitleRecorder()

    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 320, height: 480))
    window.rootViewController = UIHostingController(
      rootView: ObservedCardTabHostView(card: card, recorder: recorder)
    )
    window.makeKeyAndVisible()
    try await render(window)
    #expect(recorder.titles.last == "Inbox")

    var updatedProps = SwiftUICardProps()
    updatedProps.title = "Inbox (3)"
    cardView.update(decoded(updatedProps, changed: .title))
    try await render(window)
    #expect(recorder.titles.last == "Inbox (3)")
  }
}

// MARK: - SwiftUI ViewState

@ViewState
private final class StatefulCardState: ViewState<SwiftUICardProps>, ExpoSwiftUI.FocusableView {
  @Published var isFocused = false
  var updatedTitles: [String] = []
  var initialFlags: [Bool] = []
  var renderedLabels: [String] = []
  var resignCount = 0

  @JS nonisolated var position = 0.0
  @JS @JavaScriptActor var tagLabel = "card"

  override func didUpdateProps(_ diff: PropsDiff<SwiftUICardProps>) {
    updatedTitles.append(props.title)
    initialFlags.append(diff.isInitial)
  }

  func forceResignFirstResponder() {
    resignCount += 1
    isFocused = false
  }

  @JS nonisolated func ping() -> String {
    return "pong"
  }

  @JS @JavaScriptActor func readTagLabel() -> String {
    return tagLabel
  }

  @JS func focus() {
    isFocused = true
  }

  @JS func currentTitle() -> String {
    return props.title
  }

  @JS var label: String {
    return "card-\(tagLabel)"
  }

  @JS(symbol: "expo.test.cardSymbol") var cardSymbol: String {
    return "card-symbol"
  }
}

private final class DeinitTrackingState: ViewState<SwiftUICardProps> {
  nonisolated(unsafe) var onDeinit: (@Sendable (Bool) -> Void)?

  isolated deinit {
    onDeinit?(Thread.isMainThread)
  }
}

@ExpoView<SwiftUICardProps, DeinitTrackingState>
private struct DeinitTrackingView: View {
  var body: some View {
    EmptyView()
  }
}

@MainActor
@SharedObject
private final class NonViewSharedObject: SharedObject {
  var count = 0

  @JS func increment() -> Int {
    count += 1
    return count
  }
}

@ExpoView<SwiftUICardProps, StatefulCardState>
private struct StatefulCardView: View {
  @State private var localFlag = false

  var body: some View {
    let label = state.isFocused ? "focused" : "blurred"
    state.renderedLabels.append(label)
    return VStack {
      Text(state.isFocused ? "Focused: \(props.title)" : props.title)
      children
    }
    .accessibilityHidden(localFlag)
  }
}

@ViewState
private final class OtherSwiftUIState: ViewState<SwiftUICardProps> {}

@ExpoView<SwiftUICardProps, OtherSwiftUIState>
private struct OtherStatefulView: View {
  var body: some View {
    EmptyView()
  }
}

private final class PlainSwiftUIState: ViewState<SwiftUICardProps> {}

@ExpoView<SwiftUICardProps, PlainSwiftUIState>
private struct PlainStateView: View {
  var body: some View {
    EmptyView()
  }
}

@ExpoView<SwiftUICardProps>
private final class UIKitMismatchCardView: ExpoNativeView {}

@ExpoModule("SwiftUIStateCards", views: [StatefulCardView.self, OtherStatefulView.self, PlainStateView.self, SwiftUICardView.self])
private final class SwiftUIStateCardsModule: Module {
  @JS func readTitle(_ card: NativeViewReference<StatefulCardState>) async throws -> String {
    return try await card.call { $0.props.title }
  }

  @JS func makeController() async -> NonViewSharedObject {
    return await MainActor.run { NonViewSharedObject() }
  }
}

@Suite
@JavaScriptActor
struct SwiftUIViewStateTests {
  let appContext: TestAppContext
  private let statefulView: SwiftUINativeView<StatefulCardView>
  private let otherView: SwiftUINativeView<OtherStatefulView>
  private let statelessView: SwiftUINativeView<SwiftUICardView>
  private let uikitView: UIKitMismatchCardView

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() async throws {
    let appContext = TestAppContext()
    self.appContext = appContext
    appContext.moduleRegistry.register(moduleType: SwiftUIStateCardsModule.self, name: nil)
    (statefulView, otherView, statelessView, uikitView) = await MainActor.run {
      let previous = AppContext.mountingAppContext
      AppContext.mountingAppContext = appContext
      defer {
        AppContext.mountingAppContext = previous
      }
      let stateful = SwiftUINativeView<StatefulCardView>()
      stateful.tag = 11
      let other = SwiftUINativeView<OtherStatefulView>()
      other.tag = 12
      let stateless = SwiftUINativeView<SwiftUICardView>()
      stateless.tag = 13
      let uikit = UIKitMismatchCardView(frame: .zero)
      uikit.tag = 14
      return (stateful, other, stateless, uikit)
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

  private func evalString(_ source: String) async throws -> String {
    let runtime = try runtime
    let result = try await runtime.evalAsync(source).ref()
    return try await runtime.execute { try result.take().asString() }
  }

  @Test
  func `creates state once with appContext, keeps props fresh, and runs didUpdateProps`() async {
    await MainActor.run { [statefulView, appContext] in
      let initialState = statefulView.model.state
      #expect(initialState.appContext === appContext)
      #expect(initialState.props.title == "Untitled")

      var directProps = SwiftUICardProps()
      directProps.title = "Direct"
      let directView = StatefulCardView(
        props: directProps,
        children: ExpoSwiftUI.Children(),
        appContext: appContext
      )
      #expect(directView.state.appContext === appContext)
      #expect(directView.state.props.title == "Direct")
      #expect(directView.state.updatedTitles == ["Direct"])
      #expect(directView.state.initialFlags == [true])

      var first = SwiftUICardProps()
      first.title = "First"
      let decodedFirst = DecodedViewProps(props: first, changedProps: .title, previous: nil)
      statefulView.update(decodedFirst)

      var second = first
      second.title = "Second"
      let decodedSecond = DecodedViewProps(props: second, changedProps: .title, previous: decodedFirst)
      statefulView.update(decodedSecond)

      #expect(statefulView.model.state === initialState)
      #expect(NativeChild(model: statefulView.model).state === initialState)
      #expect(NativeChild(model: statefulView.model).content.state === initialState)
      #expect(initialState.props.title == "Second")
      #expect(initialState.updatedTitles == ["First", "Second"])
      #expect(initialState.initialFlags == [true, false])
    }
  }

  @Test
  func `published state changes re-render SwiftUI without props changing`() async throws {
    try await { @MainActor [statefulView] in
      let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 200, height: 200))
      window.rootViewController = UIHostingController(rootView: statefulView.body)
      window.makeKeyAndVisible()
      window.layoutIfNeeded()
      try await Task.sleep(nanoseconds: 100_000_000)
      window.layoutIfNeeded()
      #expect(statefulView.model.state.renderedLabels.last == "blurred")
      statefulView.model.state.isFocused = true
      try await Task.sleep(nanoseconds: 100_000_000)
      window.layoutIfNeeded()
      #expect(statefulView.model.state.renderedLabels.last == "focused")
    }()
  }

  @Test
  func `resigns focusable state on removeFromSuperview and parent unmount`() async {
    await MainActor.run { [statefulView] in
      statefulView.model.state.isFocused = true
      statefulView.removeFromSuperview()
      #expect(statefulView.model.state.resignCount == 1)
      #expect(!statefulView.model.state.isFocused)

      let parent = SwiftUINativeView<SwiftUICardView>()
      parent.mountChildComponentView(unsafeBitCast(statefulView, to: UIView.self), index: 0)
      statefulView.model.state.isFocused = true
      parent.removeFromSuperview()
      #expect(statefulView.model.state.resignCount == 2)
      #expect(!statefulView.model.state.isFocused)
    }
  }

  @Test
  func `decorates view members from @ViewState without SharedObject members`() throws {
    let runtime = try runtime
    let summary = try runtime.execute {
      try runtime.eval(
        """
        expo.modules.SwiftUIStateCards.StatefulCardView;
        const statefulKeys = Object.keys(members).sort().join(',');
        const hasRelease = 'release' in members;
        const hasAddListener = 'addListener' in members;
        const hostRef = Object.assign(Object.create(members), { __nativeTag: 11 });
        const pingResult = hostRef.ping();
        const tagLabelBefore = hostRef.readTagLabel();
        hostRef.tagLabel = 'updated';
        const labelResult = hostRef.label;
        const symbolResult = hostRef[Symbol.for('expo.test.cardSymbol')];
        expo.modules.SwiftUIStateCards.OtherStatefulView;
        const emptyStateUndefined = members === undefined;
        expo.modules.SwiftUIStateCards.PlainStateView;
        const plainUndefined = members === undefined;
        expo.modules.SwiftUIStateCards.SwiftUICardView;
        const statelessUndefined = members === undefined;
        [
          statefulKeys,
          hasRelease,
          hasAddListener,
          pingResult,
          tagLabelBefore,
          labelResult,
          symbolResult,
          emptyStateUndefined,
          plainUndefined,
          statelessUndefined,
        ].join('|')
        """
      ).asString()
    }
    #expect(
      summary == "currentTitle,focus,label,ping,position,readTagLabel,tagLabel|false|false|pong|card|card-updated|card-symbol|true|true|true"
    )
  }

  @Test
  func `reads and writes mutex-backed nonisolated property from JS and main actor`() async throws {
    let runtime = try runtime
    let fromJS = try await runtime.execute {
      try runtime.eval(
        """
        expo.modules.SwiftUIStateCards.StatefulCardView;
        const hostRef = Object.assign(Object.create(members), { __nativeTag: 11 });
        hostRef.position = 42.5;
        hostRef.position
        """
      ).asDouble()
    }
    #expect(fromJS == 42.5)
    let onMain = await MainActor.run { [statefulView] in
      let current = statefulView.model.state.position
      statefulView.model.state.position = 99.0
      return current
    }
    #expect(onMain == 42.5)
    let updatedFromJS = try await runtime.execute {
      try runtime.eval(
        """
        expo.modules.SwiftUIStateCards.StatefulCardView;
        Object.assign(Object.create(members), { __nativeTag: 11 }).position
        """
      ).asDouble()
    }
    #expect(updatedFromJS == 99.0)
  }

  @Test
  func `calls main-actor state methods through ref tag`() async throws {
    await MainActor.run { [statefulView] in
      var props = SwiftUICardProps()
      props.title = "Hello"
      statefulView.update(DecodedViewProps(props: props, changedProps: .title, previous: nil))
    }
    let result = try await evalString(
      """
      expo.modules.SwiftUIStateCards.StatefulCardView;
      members.focus.call({ __nativeTag: 11 }).then(() => members.currentTitle.call({ __nativeTag: 11 }))
      """
    )
    let isFocused = await MainActor.run { [statefulView] in statefulView.model.state.isFocused }
    #expect(result == "Hello")
    #expect(isFocused)
  }

  @Test
  func `rejects calls on host instance after view unmounts`() async throws {
    await MainActor.run { [statefulView] in statefulView.tag = 0 }
    let message = try await evalString(
      "expo.modules.SwiftUIStateCards.StatefulCardView, members.focus.call({ __nativeTag: 11 }).catch((e) => e.message)"
    )
    #expect(message.contains("Cannot find the native view 'StatefulCardState' (tag 11) because it isn't mounted"))
  }

  @Test
  func `reports type mismatch across SwiftUI and UIKit views in NativeViewRegistry`() async throws {
    let wrongSwiftUI = try await evalString(
      "expo.modules.SwiftUIStateCards.StatefulCardView, members.currentTitle.call({ __nativeTag: 12 }).catch((e) => e.message)"
    )
    #expect(wrongSwiftUI.contains("Expected the native view 'StatefulCardState', but got the ref of a 'OtherStatefulView' view (tag 12)"))

    let uikitInSwiftUI = try await evalString(
      "expo.modules.SwiftUIStateCards.StatefulCardView, members.currentTitle.call({ __nativeTag: 14 }).catch((e) => e.message)"
    )
    #expect(uikitInSwiftUI.contains("Expected the native view 'StatefulCardState', but got the ref of a 'UIKitMismatchCardView' view (tag 14)"))

    let runtime = try runtime
    let swiftUIInUIKit: String = try await runtime.execute {
      let ref = try NativeViewReference<UIKitMismatchCardView>.decode(runtime.eval("({ __nativeTag: 11 })"), in: runtime)
      do {
        _ = try ref.withMountedView { ObjectIdentifier($0) }
        return "unexpected"
      } catch {
        return (error as? Exception)?.reason ?? String(describing: error)
      }
    }
    #expect(swiftUIInUIKit.contains("Expected the native view 'UIKitMismatchCardView', but got the ref of a 'StatefulCardView' view (tag 11)"))
  }

  @Test
  func `reports errors for foreign objects and non-integer tags`() throws {
    let runtime = try runtime
    let results = try runtime.execute {
      try runtime.eval(
        """
        expo.modules.SwiftUIStateCards.StatefulCardView;
        const call = (target) => {
          try {
            return members.ping.call(target);
          } catch (e) {
            return e.message;
          }
        };
        `${call({})}|${call({ __nativeTag: 7.5 })}|${call({ __nativeTag: NaN })}`
        """
      ).asString()
    }
    let parts = results.split(separator: "|")
    #expect(parts.count == 3)
    #expect(parts[0].contains("but got a value that isn't the ref of a view"))
    #expect(parts[1].contains("but got a value that isn't the ref of a view"))
    #expect(parts[2].contains("but got a value that isn't the ref of a view"))
  }

  @Test
  func `module function takes NativeViewReference for SwiftUI ViewState`() async throws {
    await MainActor.run { [statefulView] in
      var props = SwiftUICardProps()
      props.title = "Shared"
      statefulView.update(DecodedViewProps(props: props, changedProps: .title, previous: nil))
    }
    let title = try await evalString("expo.modules.SwiftUIStateCards.readTitle({ __nativeTag: 11 })")
    #expect(title == "Shared")
  }

  @Test
  func `stateless SwiftUI view does not register in NativeViewRegistry`() {
    #expect(appContext.nativeViewRegistry.mountedEntry(tag: 13) == nil)
    withExtendedLifetime(statelessView) {}
    withExtendedLifetime(otherView) {}
    withExtendedLifetime(uikitView) {}
  }

  @Test
  func `NativeViewReference resolves ViewState on MainActor after mount and rejects if unmounted before call`() async throws {
    let lateView: SwiftUINativeView<StatefulCardView> = await MainActor.run {
      let previous = AppContext.mountingAppContext
      AppContext.mountingAppContext = appContext
      defer { AppContext.mountingAppContext = previous }
      return SwiftUINativeView<StatefulCardView>()
    }
    let runtime = try runtime

    // Decode reference BEFORE the view mounts on the main thread (as happens during useEffect/useLayoutEffect).
    let preMountRef = try await runtime.execute {
      try NativeViewReference<StatefulCardState>.decode(runtime.eval("({ __nativeTag: 21 })"), in: runtime)
    }

    // Mount on the main thread, then invoke call(_:); lookup happens on MainActor so it finds the mounted state.
    await MainActor.run {
      lateView.tag = 21
    }
    let focusedAfterMount = try await preMountRef.call { state -> Bool in
      state.isFocused = true
      return state.isFocused
    }
    #expect(focusedAfterMount == true)
    #expect(await MainActor.run { lateView.model.state.isFocused } == true)

    // Decode reference while mounted, then unmount before call(_:) runs on MainActor; must reject with NotFound.
    let preUnmountRef = try await runtime.execute {
      try NativeViewReference<StatefulCardState>.decode(runtime.eval("({ __nativeTag: 21 })"), in: runtime)
    }
    await MainActor.run {
      lateView.tag = 0
    }
    let unmountError: String = await {
      do {
        try await preUnmountRef.call { _ in }
        return "unexpected"
      } catch {
        return (error as? Exception)?.reason ?? String(describing: error)
      }
    }()
    #expect(unmountError.contains("Cannot find the native view 'StatefulCardState' (tag 21) because it isn't mounted"))
  }

  @Test
  func `MainActor SharedObject works independently of NativeViewRegistry`() async throws {
    let controllerResult = try await evalString(
      """
      expo.modules.SwiftUIStateCards.makeController().then(async (controller) => {
        const first = await controller.increment();
        const second = await controller.increment();
        let tagError = 'unexpected';
        try {
          await controller.increment.call({ __nativeTag: 11 });
        } catch (e) {
          tagError = e.code ?? e.message;
        }
        return `${first}|${second}|${tagError}`;
      })
      """
    )
    #expect(controllerResult == "1|2|ERR_NATIVE_SHARED_OBJECT_NOT_FOUND")
  }

  @Test
  func `ViewState subclass with isolated deinit deinitializes on the main thread when released from another thread`() async {
    let deinitOnMainThread = await withCheckedContinuation { continuation in
      Task.detached {
        var held: DeinitTrackingState? = await MainActor.run {
          let state = DeinitTrackingState()
          state.onDeinit = { isMainThread in
            continuation.resume(returning: isMainThread)
          }
          return state
        }
        withExtendedLifetime(held) {}
        held = nil
      }
    }
    #expect(deinitOnMainThread)
  }
}
