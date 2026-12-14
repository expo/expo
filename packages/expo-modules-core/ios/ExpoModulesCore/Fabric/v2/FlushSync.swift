// Copyright 2026-present 650 Industries. All rights reserved.

/// Runs `body` and makes the events that views of Expo Modules v2 dispatch in it synchronous: React Native runs their
/// JavaScript handlers on the main thread, while the JavaScript thread waits, and mounts the updates of the handlers
/// before the current frame is displayed. UIKit and SwiftUI views can call it. For example, a list asks for the rows
/// that come into view, so they are never blank:
///
///     flushSync {
///       props.onVisibleRangeChange(range)
///     }
///
/// The main thread waits for the JavaScript thread to finish its current task and for React to render, so use it only
/// for updates that must be in the current frame. Events that other threads dispatch while `body` runs stay
/// asynchronous.
///
/// - Note: It's built on React Native's `experimental_flushSync`, so it's experimental too: its behavior can change
///   with a React Native version.
@MainActor
public func flushSync(_ body: () -> Void) {
  ExpoNativeViewObjC.__withSynchronousEvents(body)
}
