// Copyright 2026-present 650 Industries. All rights reserved.

import Combine
import ExpoModulesJSI

/// Persistent state and `@JS` member container for a SwiftUI view of Expo Modules v2.
///
/// A SwiftUI view struct is recreated whenever its props or children change, so `@JS` functions and properties live on
/// a `ViewState` subclass instead. Core creates the state once for each mounted view on the main thread, binds its
/// `appContext`, keeps `props` current, and registers it in `NativeViewRegistry` so calls on `ref.current` find it.
///
/// Subclass `ViewState<Props>`, attach `@ViewState` when the state defines `@JS` members, and bind it to the view with
/// `@ExpoView<Props, State>`:
///
///     @ViewState
///     final class TextFieldState: ViewState<TextFieldProps> {
///       @Published var isFocused = false
///
///       @JS func focus() {
///         isFocused = true
///       }
///     }
///
///     @ExpoView<TextFieldProps, TextFieldState>
///     struct TextFieldView: View {
///       var body: some View { ... }
///     }
///
/// `ViewState` doesn't declare `isolated deinit` (due to Swift 6.3 library-evolution module interface constraints), so
/// a state released from another thread can deinitialize off the main actor. Subclasses that hold main-actor-only
/// resources or cleanup logic should declare their own `isolated deinit`.
@MainActor
open class ViewState<Props: AnyViewProps>: ObservableObject, AnyNativeViewTarget {
  /// The app context that the view belongs to.
  public internal(set) weak var appContext: AppContext?

  /// The `DecodedViewProps` of the mounted props, or `nil` before the first props are applied.
  @usableFromInline
  @exclusivity(unchecked)
  internal final var decodedProps: DecodedViewProps<Props>?

  public required init() {}

  // Don't declare `isolated deinit` here: Swift 6.3 emits a nonisolated `@objc deinit` in the module interface of
  // external subclasses that omit `deinit`, failing `SwiftVerifyEmittedModuleInterface` in library-evolution builds.
  // A subclass that needs main-actor cleanup can declare its own `isolated deinit`.

  /// The current props of the view. Before the first `didUpdateProps(_:)`, they are `Props()`.
  /// `@inlinable`, so the access is specialized for `Props` in the module that declares the state.
  @inlinable
  public final var props: Props {
    _read {
      if let decodedProps {
        yield decodedProps.props
      } else {
        yield Props()
      }
    }
  }

  /// Called on the main thread when the view gets new props, with what changed since the props it had.
  /// The first call has all props, also when React sets none of them.
  open func didUpdateProps(_ diff: PropsDiff<Props>) {}

  /// The name of the state class for error messages.
  open nonisolated class var _jsName: String {
    return unqualifiedTypeName(self)
  }

  /// Whether the state class has `@JS` members that ``_decorateView(prototype:in:)`` binds.
  /// Framework-internal (leading underscore). `@ViewState` overrides it.
  open nonisolated class var _hasJSMembers: Bool {
    return false
  }

  /// Binds the state class's `@JS` members onto the view's JavaScript members object.
  /// Framework-internal (leading underscore). `@ViewState` overrides it.
  @JavaScriptActor
  open class func _decorateView(prototype: borrowing JavaScriptObject, in runtime: JavaScriptRuntime) throws {}
}
