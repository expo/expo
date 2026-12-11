// Copyright 2026-present 650 Industries. All rights reserved.

#if os(iOS)
// Also brings in the subclass header, required to set `state` from the touch callbacks.
import UIKit.UIGestureRecognizerSubclass

/**
 Cancels SwiftUI's gestures inside a hosting view once the scroll view around it starts to scroll.
 When a scroll view's pan begins, UIKit fails only the recognizers that have not begun yet, and
 `cancelsTouchesInView` reaches views, not recognizers. Inside a sheet, SwiftUI's recognizer on the
 hosting view has already begun by then, so it keeps tracking the touch and presses the control
 when the finger lifts, although the drag scrolled the list.
 */
internal final class ScrollPanTouchGate: UIGestureRecognizer {
  init() {
    super.init(target: nil, action: nil)
    // Both default to true. Never hold a touch back, and never let React Native's handler see a
    // reason to cancel: it calls `_cancelTouches` for any outside recognizer that cancels in view.
    delaysTouchesEnded = false
    cancelsTouchesInView = false
  }

  // MARK: - Installing

  /**
   Adds one gate to the window. The window owns it for as long as it lives, and the gate stays
   inert until a touch starts inside a hosting view, so there is nothing to tear down per host.
   */
  static func install(in window: UIWindow) {
    let isInstalled = window.gestureRecognizers?.contains { $0 is ScrollPanTouchGate } ?? false
    guard !isInstalled else {
      return
    }
    window.addGestureRecognizer(ScrollPanTouchGate())
  }

  // MARK: - UIGestureRecognizer

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesBegan(touches, with: event)
    state = .failed
  }
}
#endif
