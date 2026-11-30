// Copyright 2026-present 650 Industries. All rights reserved.

import UIKit

/// The mounted UIKit views of Expo Modules API 2.0 in an app context, by their React tag. Fabric's component view
/// registry can be read only on the main thread. This map can be read on any thread, so `NativeViewReference` finds a
/// view the same way on the main thread and on the JavaScript thread.
///
/// Only the main thread writes it: Fabric sets the tag of a view when it mounts the view, and sets it to 0 when it
/// unmounts the view (see `ExpoNativeView.tag`). The map holds the views strongly, so only the main thread releases its
/// references. UIKit views must be deallocated on the main thread.
internal final class MountedNativeViews: Sendable {
  private let views = Mutex<[Int: UIView]>([:])

  /// Adds the view that Fabric mounted with the given tag.
  @MainActor
  func add(_ view: UIView, tag: Int) {
    // A replaced view is released after the lock, so its deinit doesn't run while the lock is held.
    _ = views.withLock { views in
      views.updateValue(view, forKey: tag)
    }
  }

  /// Removes the view that Fabric unmounted, when the map still has this view for the tag.
  @MainActor
  func remove(_ view: UIView, tag: Int) {
    _ = views.withLock { views -> UIView? in
      guard views[tag] === view else {
        return nil
      }
      return views.removeValue(forKey: tag)
    }
  }

  /// Calls `body` with the mounted view of the given type that has the tag, or with `nil` when there is none. The lock
  /// is held while `body` runs, so the main thread can't remove the view and leave the last reference to this thread.
  func withView<View, Result>(tag: Int, ofType type: View.Type, _ body: (View?) throws -> Result) rethrows -> Result {
    return try views.withLock { views in
      return try body(views[tag] as? View)
    }
  }
}
