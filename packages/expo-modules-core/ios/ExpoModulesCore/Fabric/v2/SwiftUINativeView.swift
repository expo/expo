// Copyright 2026-present 650 Industries. All rights reserved.

import SwiftUI

/// The Fabric component view of a SwiftUI view of Expo Modules v2. It holds the props and the children, and the SwiftUI
/// view or the `Host` that it's mounted in renders `Content` with them.
internal final class SwiftUINativeView<Content: AnyNativeSwiftUIView>: ExpoSwiftUIViewObjC, @MainActor ExpoSwiftUI.AnyChild {
  let model = SwiftUINativeViewModel<Content>()

  override var tag: Int {
    didSet {
      model.tagDidChange(from: oldValue, to: tag)
    }
  }

  override func updateDecodedProps(_ decodedProps: UnsafeRawPointer?) {
    model.apply(decodedProps, eventEmitter: self)
  }

  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    model.mountChild(childComponentView, at: index)
  }

  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    model.unmountChild(childComponentView)
  }

  override func removeFromSuperview() {
    model.resignFirstResponderInSubtree()
    super.removeFromSuperview()
  }

  // MARK: - ExpoSwiftUI.AnyChild

  @MainActor
  var body: some View {
    NativeChild(model: model)
  }

  @MainActor
  var childView: some View {
    body
  }

  var id: ObjectIdentifier {
    ObjectIdentifier(self)
  }

  var uiView: UIView? {
    nil
  }

  @MainActor
  func `as`<Requested: AnyNativeSwiftUIView>(_ type: Requested.Type) -> NativeChild<Requested>? {
    return model.nativeChild(as: type)
  }
}

#if !os(macOS)
/// The component view of a SwiftUI view of Expo Modules v2 in debug builds. It works like `SwiftUINativeView`, but its
/// base class is a `UIView`, so a view outside `<Host>` logs an error instead of crashing the app.
internal final class SwiftUINativeViewDev<Content: AnyNativeSwiftUIView>: ExpoSwiftUIViewObjCDev, @MainActor ExpoSwiftUI.AnyChild {
  let model = SwiftUINativeViewModel<Content>()

  override var tag: Int {
    didSet {
      model.tagDidChange(from: oldValue, to: tag)
    }
  }

  override func updateDecodedProps(_ decodedProps: UnsafeRawPointer?) {
    model.apply(decodedProps, eventEmitter: self)
  }

  override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    model.mountChild(childComponentView, at: index)
  }

  override func unmountChildComponentView(_ childComponentView: UIView, index: Int) {
    model.unmountChild(childComponentView)
  }

  override func removeFromSuperview() {
    model.resignFirstResponderInSubtree()
    super.removeFromSuperview()
  }

  // MARK: - ExpoSwiftUI.AnyChild

  @MainActor
  var body: some View {
    NativeChild(model: model)
  }

  @MainActor
  var childView: some View {
    body
  }

  var id: ObjectIdentifier {
    ObjectIdentifier(self)
  }

  var uiView: UIView? {
    nil
  }

  @MainActor
  func `as`<Requested: AnyNativeSwiftUIView>(_ type: Requested.Type) -> NativeChild<Requested>? {
    return model.nativeChild(as: type)
  }
}
#endif

/// The props and the children of a SwiftUI view of Expo Modules v2, which its component view updates on the main
/// thread. `NativeChild` observes it and creates `Content` again when they change.
internal final class SwiftUINativeViewModel<Content: AnyNativeSwiftUIView>: ObservableObject {
  // Stored so `objectWillChange` is a plain property read instead of Combine's O(live objects) side-table lookup.
  let objectWillChange = ObservableObjectPublisher()

  /// The app context that the view belongs to. `NativeChild` passes it to `Content`.
  private(set) weak var appContext: AppContext?

  /// The persistent state of the view, or `()` for a view without a `ViewState` subclass.
  let state: Content.StateType

  init() {
    // Fabric creates the component views, and so their models, on the main thread.
    let (appContext, state) = MainActor.assumeIsolated {
      let appContext = AppContext.appContextForNewViews
      return (appContext, UncheckedStateBox(value: Content._makeState(appContext: appContext)))
    }
    self.appContext = appContext
    self.state = state.value
  }

  /// The mounted props, or `nil` before Fabric mounts the first props.
  private(set) var decodedProps: DecodedViewProps<Content.Props>?

  /// The React children, in order: the component views of SwiftUI views, and `UIViewHost` for the other views.
  private(set) var children: [ExpoSwiftUI.Child] = []

  var props: Content.Props {
    return decodedProps?.props ?? Content.Props()
  }

  /// Fabric sets the tag when it mounts the view, and sets it to 0 when it unmounts the view, on the main thread.
  /// Views with a `ViewState` register the state object (not the component view) in `NativeViewRegistry`, so
  /// calls on `ref.current` find the state without moving a view off the main thread.
  @MainActor
  func tagDidChange(from oldTag: Int, to newTag: Int) {
    guard newTag != oldTag,
      let state = Content._registeredState(from: state),
      let registry = appContext?.nativeViewRegistry
    else {
      return
    }
    if oldTag != 0 {
      registry.remove(state, tag: oldTag)
    }
    if newTag != 0 {
      registry.add(state, viewName: Content._jsName, tag: newTag)
    }
  }

  /// Applies the decoded props that Fabric mounts, an unretained `DecodedViewProps<Content.Props>`, or `nil` when no
  /// props of the view were decoded. Like `ExpoNativeView`, the view gets the defaults when React sets none of its props.
  @MainActor
  func apply(_ pointer: UnsafeRawPointer?, eventEmitter: any ViewEventEmitting) {
    let old = decodedProps
    let new: DecodedViewProps<Content.Props>

    if let pointer {
      let object = Unmanaged<AnyObject>.fromOpaque(pointer).takeUnretainedValue()
      new = unsafeDowncast(object, to: DecodedViewProps<Content.Props>.self)
    } else if old == nil {
      let (props, events) = initialViewProps(Content.Props.self)
      new = DecodedViewProps(props: props, changedProps: [], previous: nil, events: events)
    } else {
      return
    }
    if new === old {
      return
    }
    if let events = new.events, events !== old?.events {
      events.connect(eventEmitter)
    }
    objectWillChange.send()
    decodedProps = new
    Content._applyDecodedProps(old: old, new: new, to: state)
  }

  @MainActor
  func mountChild(_ childComponentView: UIView, at index: Int) {
    let child: any ExpoSwiftUI.AnyChild
    if let view = childComponentView as AnyObject as? (any ExpoSwiftUI.AnyChild) {
      child = view
    } else {
      child = ExpoSwiftUI.UIViewHost(view: childComponentView)
    }
    objectWillChange.send()
    children.insert(ExpoSwiftUI.Child(child), at: index)
  }

  @MainActor
  func unmountChild(_ childComponentView: UIView) {
    // React Native asserts that the view has no superview after it's unmounted.
    childComponentView.removeFromSuperview()

    let childId = (childComponentView as AnyObject as? (any ExpoSwiftUI.AnyChild))?.id ?? ObjectIdentifier(childComponentView)
    guard let index = children.firstIndex(where: { $0.base.id == childId }) else {
      return
    }
    (children[index].base as? ExpoSwiftUI.UIViewHost)?.didUnmount()
    objectWillChange.send()
    children.remove(at: index)
  }

  /// Resigns the first responder in this view's state and its children, as `UIView.removeFromSuperview` does for its
  /// subviews. A text field that stays the first responder while SwiftUI tears it down crashes.
  @MainActor
  func resignFirstResponderInSubtree() {
    if let focusableState = Content._registeredState(from: state) as? any ExpoSwiftUI.FocusableView {
      focusableState.forceResignFirstResponder()
    }
    for child in children {
      (child.base as? any ExpoSwiftUI.FocusableViewContainer)?.resignFirstResponderInSubtree()
    }
  }

  /// Returns the view as a child of the given type, or `nil` when `Content` is another type.
  @MainActor
  func nativeChild<Requested: AnyNativeSwiftUIView>(as type: Requested.Type) -> NativeChild<Requested>? {
    guard Requested.self == Content.self else {
      return nil
    }
    // `Requested` is `Content`, so the model is a `SwiftUINativeViewModel<Requested>`.
    return NativeChild(model: unsafeDowncast(self, to: SwiftUINativeViewModel<Requested>.self))
  }
}

/// Transfers the initial `Content.StateType` out of `MainActor.assumeIsolated` during `SwiftUINativeViewModel.init()`,
/// which always runs on the main thread, because `AnyNativeSwiftUIView.StateType` isn't constrained to `Sendable`.
private struct UncheckedStateBox<Value>: @unchecked Sendable {
  let value: Value
}

extension SwiftUINativeView: ExpoSwiftUI.FocusableViewContainer {
  @MainActor
  func resignFirstResponderInSubtree() {
    model.resignFirstResponderInSubtree()
  }
}

#if !os(macOS)
extension SwiftUINativeViewDev: ExpoSwiftUI.FocusableViewContainer {
  @MainActor
  func resignFirstResponderInSubtree() {
    model.resignFirstResponderInSubtree()
  }
}
#endif
