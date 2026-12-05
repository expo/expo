// Copyright 2026-present 650 Industries. All rights reserved.

import Combine

/// Marker protocol conformed to by `ViewState<Props>` so `SharedObject` only falls back to `NativeViewRegistry`
/// for `ViewState` subclasses (and base `SharedObject`), not unrelated `SharedObject` classes.
internal protocol _ViewRegistryResolvable {}

/// Persistent state and `@JS` member container for a SwiftUI view of Expo Modules v2.
///
/// A SwiftUI view struct is recreated whenever its props or children change, so `@JS` functions and properties live on
/// a `ViewState` subclass instead. Core creates the state once for each mounted view on the main thread, binds its
/// `appContext`, keeps `props` current, and registers it in `NativeViewRegistry` so calls on `ref.current` find it.
///
/// Subclass `ViewState<Props>` with `@MainActor` and `@SharedObject`, and bind it to the view with
/// `@ExpoView<Props, State>`:
///
///     @MainActor
///     @SharedObject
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
@MainActor
open class ViewState<Props: AnyViewProps>: SharedObject, ObservableObject {
  /// The `DecodedViewProps` of the mounted props, or `nil` before the first props are applied.
  @usableFromInline
  @exclusivity(unchecked)
  internal final var decodedProps: DecodedViewProps<Props>?

  public required override init() {
    super.init()
  }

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
}

extension ViewState: _ViewRegistryResolvable {}
