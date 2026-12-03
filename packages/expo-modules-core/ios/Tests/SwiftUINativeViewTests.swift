// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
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

  @Test
  func `registers the component view class`() throws {
    let componentName = "swiftui_native_view_tests_SwiftUICardView"
    ExpoNativeView.registerComponent(SwiftUICardView.self, componentName: componentName)

    let viewClass: AnyClass = SwiftUICardView._componentViewBaseClass
    #expect(EXTestNewComponentDescriptor(viewClass: viewClass).componentName == componentName)
    #expect(try newComponentView(of: viewClass) is any ExpoSwiftUI.AnyChild)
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
