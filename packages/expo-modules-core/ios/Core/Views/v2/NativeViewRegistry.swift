// Copyright 2026-present 650 Industries. All rights reserved.

/// An entry in `NativeViewRegistry`: either a mounted UIKit view (`ExpoNativeView`) or the `ViewState`
/// of a mounted SwiftUI view (`SwiftUINativeView`).
internal struct MountedNativeView: @unchecked Sendable {
  let target: AnyObject
  private let explicitViewName: String?

  init(_ view: ExpoNativeView) {
    self.target = view
    self.explicitViewName = nil
  }

  init(target: AnyObject, viewName: String) {
    self.target = target
    self.explicitViewName = viewName
  }

  var viewName: String {
    if let explicitViewName {
      return explicitViewName
    }
    let mountedType: Any.Type = type(of: target)
    return (mountedType as? any AnyNativeViewTarget.Type)?._jsName ?? String(describing: mountedType)
  }
}

/// The mounted UIKit views and stateful SwiftUI views of Expo Modules API 2.0 in an app context, by their React tag.
/// It has no views of Expo Modules API 1.0 or of React Native. `NativeViewReference` finds views here. Fabric's
/// component view registry can be read only on the main thread. This map can be read on any thread, so lookups work
/// the same way on the main thread and on the JavaScript thread.
///
/// Only the main thread writes it: Fabric sets the tag of a view when it mounts the view, and sets it to 0 when it
/// unmounts the view (see `ExpoNativeView.tag` and `SwiftUINativeView.tag`). The lock is held only to read or write the
/// map. Another thread can keep a UIKit view after the lookup, also while the main thread unmounts it, since
/// `ExpoNativeView` deinitializes on the main thread. For SwiftUI views, the map stores only the `ViewState` so no
/// component view leaves the main thread.
internal final class NativeViewRegistry: Sendable {
  private let views = Mutex<[Int: MountedNativeView]>([:])

  /// Adds the UIKit view that Fabric mounted with the given tag.
  @MainActor
  func add(_ view: ExpoNativeView, tag: Int) {
    // A replaced entry is released after the lock, so its deinit doesn't run while the lock is held.
    _ = views.withLock { views in
      views.updateValue(MountedNativeView(view), forKey: tag)
    }
  }

  /// Adds the SwiftUI view state that Fabric mounted with the given tag.
  @MainActor
  func add(_ state: AnyObject, viewName: String, tag: Int) {
    _ = views.withLock { views in
      views.updateValue(MountedNativeView(target: state, viewName: viewName), forKey: tag)
    }
  }

  /// Removes the view or state that Fabric unmounted, when the map still has this instance for the tag.
  @MainActor
  func remove(_ target: AnyObject, tag: Int) {
    _ = views.withLock { views -> MountedNativeView? in
      guard let existing = views[tag], existing.target === target else {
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
