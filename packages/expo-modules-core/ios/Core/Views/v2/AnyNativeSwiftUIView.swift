// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import SwiftUI

/// A SwiftUI view of Expo Modules v2. `@ExpoView<Props>` conforms a SwiftUI view struct to it, and adds the `props`
/// and `children` constants, the weak `appContext` property and the initializer:
///
///     @ExpoView<CardProps>
///     struct CardView: View {
///       var body: some View {
///         VStack {
///           Text(props.title)
///           children
///         }
///       }
///     }
///
/// Core creates the struct again with the current props and children when either changes, and SwiftUI keeps the
/// view's `@State` as long as the view stays mounted. A view with `@JS` members or persistent state binds a
/// ``ViewState`` subclass with `@ExpoView<Props, State>`. The view renders inside a `Host`, and it can contain, or be
/// contained by, the SwiftUI views of `ExpoSwiftUI.View`.
@MainActor
public protocol AnyNativeSwiftUIView: AnyNativeView, SwiftUI.View {
  /// The persistent state type of the view, or `Void` for a view without a ``ViewState`` subclass.
  /// Named `StateType` rather than `State` so it doesn't shadow SwiftUI's `@State` property wrapper.
  associatedtype StateType = Void

  init(props: Props, children: ExpoSwiftUI.Children, appContext: AppContext?)
  init(props: Props, state: StateType, children: ExpoSwiftUI.Children, appContext: AppContext?)

  /// Creates the initial state of a mounted view on the main thread. Framework-internal (leading underscore).
  static func _makeState(appContext: AppContext?) -> StateType

  /// Applies decoded props to the view's state, if the view has one. Framework-internal (leading underscore).
  static func _applyDecodedProps(
    old: DecodedViewProps<Props>?,
    new: DecodedViewProps<Props>,
    to state: StateType
  )

  /// Returns the view's state as a `SharedObject` for `NativeViewRegistry`, or `nil` for a view without a state class.
  /// Framework-internal (leading underscore).
  static func _registeredState(from state: StateType) -> SharedObject?
}

extension AnyNativeSwiftUIView {
  public static var _componentViewBaseClass: AnyClass {
    return SwiftUINativeView<Self>.self
  }
}

extension AnyNativeSwiftUIView where StateType == Void {
  public init(props: Props, state: Void, children: ExpoSwiftUI.Children, appContext: AppContext?) {
    self.init(props: props, children: children, appContext: appContext)
  }

  public static func _makeState(appContext: AppContext?) {}

  public static func _applyDecodedProps(
    old: DecodedViewProps<Props>?,
    new: DecodedViewProps<Props>,
    to state: Void
  ) {}

  public static func _registeredState(from state: Void) -> SharedObject? {
    return nil
  }
}

extension AnyNativeSwiftUIView where StateType: ViewState<Props> {
  public init(props: Props, children: ExpoSwiftUI.Children, appContext: AppContext?) {
    self.init(props: props, state: Self._makeState(appContext: appContext), children: children, appContext: appContext)
  }

  public static func _makeState(appContext: AppContext?) -> StateType {
    let state = StateType()
    state.appContext = appContext
    return state
  }

  public static func _applyDecodedProps(
    old: DecodedViewProps<Props>?,
    new: DecodedViewProps<Props>,
    to state: StateType
  ) {
    state.decodedProps = new
    state.didUpdateProps(
      PropsDiff(old: old, new: new, changedProps: new.changedProps(since: old))
    )
  }

  public static func _registeredState(from state: StateType) -> SharedObject? {
    return state
  }

  public nonisolated static var _hasJSMembers: Bool {
    return StateType._jsClassType != nil
  }

  @JavaScriptActor
  public static func _decorateView(prototype: borrowing JavaScriptObject, in runtime: JavaScriptRuntime) throws {
    guard let classType = StateType._jsClassType else {
      return
    }
    var chain: [any AnyJavaScriptClass.Type] = []
    var current: (any AnyJavaScriptClass.Type)? = classType
    while let type = current {
      chain.append(type)
      current = type._jsSuperclassType
    }
    try chain[0]._decorateClass(prototype: prototype, in: runtime)
    guard chain.count > 1 else {
      return
    }
    // Decorate each ancestor onto a temporary object and copy only descriptors missing from `prototype`,
    // because `@SharedObject` defines `@JS` properties with `configurable: false` and decorating ancestors first
    // onto `prototype` would silently drop subclass overrides or throw when a subclass method shadows a property.
    let copyMissingOwnDescriptors = try runtime.coreRuntimeCache.copyMissingOwnDescriptors {
      try runtime.eval(
        label: "expo-modules-core/copy-missing-own-descriptors.js",
        copyMissingOwnDescriptorsSource
      ).asFunction()
    }
    for type in chain.dropFirst() {
      let ancestorPrototype = runtime.createObject()
      try type._decorateClass(prototype: ancestorPrototype, in: runtime)
      let arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
      arguments.emplace(prototype.asValue(), at: 0)
      arguments.emplace(ancestorPrototype.takeValue(), at: 1)
      _ = try copyMissingOwnDescriptors.function.call(arguments: arguments)
    }
  }
}

private let copyMissingOwnDescriptorsSource = """
  (function (target, source) {
    for (const key of Reflect.ownKeys(source)) {
      if (!Object.prototype.hasOwnProperty.call(target, key)) {
        const descriptor = Object.getOwnPropertyDescriptor(source, key);
        if (descriptor) {
          Reflect.defineProperty(target, key, descriptor);
        }
      }
    }
  })
  """

extension ExpoSwiftUI {
  /// The React children of a SwiftUI view of Expo Modules v2, in order. As a view, it renders all of them, so a body
  /// can place them with `VStack { children }`. As a collection, it gives each child, for example to find one by its
  /// type with `Child.as(_:)`.
  public struct Children: RandomAccessCollection {
    internal let elements: [Child]

    /// No children, for example to create a view in a SwiftUI preview.
    public init() {
      self.elements = []
    }

    internal init(_ elements: [Child]) {
      self.elements = elements
    }

    public var startIndex: Int {
      return elements.startIndex
    }

    public var endIndex: Int {
      return elements.endIndex
    }

    public subscript(position: Int) -> Child {
      return elements[position]
    }
  }

  /// A React child of a SwiftUI view of Expo Modules v2: a SwiftUI view of Expo Modules, or a UIKit view. As a view,
  /// it renders the child.
  public struct Child: Identifiable {
    /// The identity of a child. It stays the same while the child is mounted.
    public struct ID: Hashable {
      fileprivate let identity: ChildIdentity
    }

    public let id: ID

    internal let base: any AnyChild

    /// Called on the main thread when the view mounts the child, because the identity of a child is isolated to the
    /// main actor.
    @MainActor
    internal init(_ base: any AnyChild) {
      self.id = ID(identity: base.childIdentity)
      self.base = base
    }

    /// Returns the child as a SwiftUI view of Expo Modules v2 of the given type, or `nil` when it's another view.
    @MainActor
    public func `as`<Content: AnyNativeSwiftUIView>(_ type: Content.Type) -> NativeChild<Content>? {
      return base.as(type)
    }

    /// Returns the child as a SwiftUI view of `ExpoSwiftUI.View` of the given type, or `nil` when it's another view.
    @MainActor
    public func `as`<Content: ExpoSwiftUI.View>(_ type: Content.Type) -> Content? {
      return base.childView as? Content
    }
  }
}

/// A child that is a SwiftUI view of Expo Modules v2 of a known type, which `ExpoSwiftUI.Child.as(_:)` returns. As a
/// view, it renders `Content`, and it updates when the child's props or children change. `props`, `children` and
/// `content` return the current values; wrap the child with `@ObservedChild` when a parent body reads them and needs
/// to update when only the child changes.
public struct NativeChild<Content: AnyNativeSwiftUIView>: SwiftUI.View {
  @ObservedObject internal var model: SwiftUINativeViewModel<Content>

  internal init(model: SwiftUINativeViewModel<Content>) {
    self.model = model
  }

  /// The props that the child has now.
  public var props: Content.Props {
    return model.props
  }

  /// The persistent state of the child, or `()` when the child has no state class.
  public var state: Content.StateType {
    return model.state
  }

  /// The children that the child has now.
  public var children: ExpoSwiftUI.Children {
    return ExpoSwiftUI.Children(model.children)
  }

  /// The view struct with the current props, state, children and app context, for example to call a method of the view.
  public var content: Content {
    return Content(props: model.props, state: model.state, children: children, appContext: model.appContext)
  }

  public var body: Content {
    return content
  }
}

/// Observes a `NativeChild` inside a `View`, `TabContent`, `ToolbarContent`, or `ViewModifier` so its body updates
/// when the child's props or children change.
@MainActor
@propertyWrapper
public struct ObservedChild<Content: AnyNativeSwiftUIView>: DynamicProperty {
  @ObservedObject private var model: SwiftUINativeViewModel<Content>

  public init(wrappedValue: NativeChild<Content>) {
    _model = ObservedObject(wrappedValue: wrappedValue.model)
  }

  public var wrappedValue: NativeChild<Content> {
    return NativeChild(model: model)
  }
}

// The conformances are in extensions, so they don't isolate the types to the main actor.
extension ExpoSwiftUI.Children: SwiftUI.View {
  public var body: some SwiftUI.View {
    ForEach(elements) { $0 }
  }
}

extension ExpoSwiftUI.Child: SwiftUI.View {
  public var body: some SwiftUI.View {
    let view: any SwiftUI.View = base.childView
    AnyView(view)
  }
}
