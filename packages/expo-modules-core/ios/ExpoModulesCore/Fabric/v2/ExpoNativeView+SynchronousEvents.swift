// Copyright 2026-present 650 Industries. All rights reserved.

extension ExpoNativeView {
  /// Runs `body` and makes the events that views of Expo Modules v2 dispatch in it synchronous: React Native runs
  /// their JavaScript handlers on the main thread, while the JavaScript thread waits, and mounts the updates of the
  /// handlers before the current frame is displayed. UIKit and SwiftUI views can call it. For example, a list asks for
  /// the rows that come into view, so they are never blank:
  ///
  ///     ExpoNativeView.withSynchronousEvents {
  ///       props.onVisibleRangeChange(range)
  ///     }
  ///
  /// Unlike React DOM's `flushSync`, it doesn't handle the events before it returns. React Native handles them at the
  /// end of the current run loop turn, or in the display phase of Core Animation when they're dispatched during its
  /// layout pass. So the code after it can't read the props or the views that the handlers change.
  ///
  /// In the layout pass of Core Animation, React Native finds where to handle the events through the window of the
  /// view. A SwiftUI view of Expo Modules v2 has no window, so its events from that pass are handled in the next run
  /// loop turn, one frame later. The events of UIKit views are handled in the current frame.
  ///
  /// The main thread waits for the JavaScript thread to finish its current task and for React to render, so use it
  /// only for updates that must be in the current frame. Events that other threads dispatch while `body` runs stay
  /// asynchronous.
  ///
  /// - Note: It's built on React Native's `experimental_flushSync`, so it's experimental too: its behavior can change
  ///   with a React Native version.
  @MainActor
  public static func withSynchronousEvents<T, E: Error>(_ body: () throws(E) -> T) throws(E) -> T {
    var result: Result<T, E>?
    ExpoNativeViewObjC.__withSynchronousEvents {
      result = Result(catching: body)
    }
    // The block runs before `__withSynchronousEvents` returns.
    return try result!.get()
  }
}
