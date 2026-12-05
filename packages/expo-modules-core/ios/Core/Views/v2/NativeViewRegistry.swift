// Copyright 2026-present 650 Industries. All rights reserved.

/// An entry in `NativeViewRegistry`: either a mounted UIKit view (`ExpoNativeView`) or the `ViewState` shared object
/// of a mounted SwiftUI view (`SwiftUINativeView`).
internal enum MountedNativeView: @unchecked Sendable {
  case uikit(ExpoNativeView)
  case swiftUI(state: SharedObject, viewName: String)

  var viewName: String {
    switch self {
    case .uikit(let view):
      let mountedType = type(of: view)
      return (mountedType as? any AnyNativeView.Type)?._jsName ?? String(describing: mountedType)
    case .swiftUI(_, let viewName):
      return viewName
    }
  }
}

/// The mounted UIKit views and stateful SwiftUI views of Expo Modules API 2.0 in an app context, by their React tag.
/// It has no views of Expo Modules API 1.0 or of React Native. `NativeViewReference`, `SharedObjectReference`, and
/// `SharedObject.native(from:in:as:)` find views here. Fabric's component view registry can be read only on the main
/// thread. This map can be read on any thread, so lookups work the same way on the main thread and on the JavaScript
/// thread.
///
/// Only the main thread writes it: Fabric sets the tag of a view when it mounts the view, and sets it to 0 when it
/// unmounts the view (see `ExpoNativeView.tag` and `SwiftUINativeView.tag`). The lock is held only to read or write the
/// map. Another thread can keep a UIKit view after the lookup, also while the main thread unmounts it, since
/// `ExpoNativeView` deinitializes on the main thread. For SwiftUI views, the map stores only the `ViewState` shared
/// object so no component view leaves the main thread.
internal final class NativeViewRegistry: Sendable {
  private let views = Mutex<[Int: MountedNativeView]>([:])

  /// Adds the UIKit view that Fabric mounted with the given tag.
  @MainActor
  func add(_ view: ExpoNativeView, tag: Int) {
    // A replaced entry is released after the lock, so its deinit doesn't run while the lock is held.
    _ = views.withLock { views in
      views.updateValue(.uikit(view), forKey: tag)
    }
  }

  /// Adds the SwiftUI view state that Fabric mounted with the given tag.
  @MainActor
  func add(_ state: SharedObject, viewName: String, tag: Int) {
    _ = views.withLock { views in
      views.updateValue(.swiftUI(state: state, viewName: viewName), forKey: tag)
    }
  }

  /// Removes the UIKit view that Fabric unmounted, when the map still has this view for the tag.
  @MainActor
  func remove(_ view: ExpoNativeView, tag: Int) {
    _ = views.withLock { views -> MountedNativeView? in
      guard case .uikit(let existing) = views[tag], existing === view else {
        return nil
      }
      return views.removeValue(forKey: tag)
    }
  }

  /// Removes the SwiftUI view state that Fabric unmounted, when the map still has this state for the tag.
  @MainActor
  func remove(_ state: SharedObject, tag: Int) {
    _ = views.withLock { views -> MountedNativeView? in
      guard case .swiftUI(let existing, _) = views[tag], existing === state else {
        return nil
      }
      return views.removeValue(forKey: tag)
    }
  }

  /// The mounted entry that has the tag, or `nil` when there is none.
  func mountedEntry(tag: Int) -> MountedNativeView? {
    return views.withLock { views in
      views[tag]
    }
  }
}
