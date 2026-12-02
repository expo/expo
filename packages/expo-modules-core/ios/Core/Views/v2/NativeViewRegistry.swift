// Copyright 2026-present 650 Industries. All rights reserved.

import UIKit

/// The mounted UIKit views of Expo Modules API 2.0 in an app context, by their React tag. It has no views of Expo
/// Modules API 1.0 or of React Native. `NativeViewReference` finds its view here. Fabric's component view registry can
/// be read only on the main thread. This map can be read on any thread, so `NativeViewReference` finds a view the same
/// way on the main thread and on the JavaScript thread.
///
/// Only the main thread writes it: Fabric sets the tag of a view when it mounts the view, and sets it to 0 when it
/// unmounts the view (see `ExpoNativeView.tag`). The lock is held only to read or write the map. Another thread can
/// keep a view after the lookup, also while the main thread unmounts it, since `ExpoNativeView` deinitializes on the
/// main thread, as UIKit views must.
internal final class NativeViewRegistry: Sendable {
  private let views = Mutex<[Int: ExpoNativeView]>([:])

  /// Adds the view that Fabric mounted with the given tag.
  @MainActor
  func add(_ view: ExpoNativeView, tag: Int) {
    // A replaced view is released after the lock, so its deinit doesn't run while the lock is held.
    _ = views.withLock { views in
      views.updateValue(view, forKey: tag)
    }
  }

  /// Removes the view that Fabric unmounted, when the map still has this view for the tag.
  @MainActor
  func remove(_ view: ExpoNativeView, tag: Int) {
    _ = views.withLock { views -> ExpoNativeView? in
      guard views[tag] === view else {
        return nil
      }
      return views.removeValue(forKey: tag)
    }
  }

  /// The mounted view of the given type that has the tag, or `nil` when there is none.
  func mountedView<View>(tag: Int, ofType type: View.Type) -> View? {
    return views.withLock { views in
      views[tag] as? View
    }
  }
}
