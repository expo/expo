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
  /**
   The touches that began inside a hosting view, keyed by the scroll view pan that tracks them.
   */
  private var touchesByPan: [ObjectIdentifier: [UITouch]] = [:]

  init() {
    super.init(target: nil, action: nil)
    // Both default to true. Never hold a touch back, and never let React Native's handler see a
    // reason to cancel: it calls `_cancelTouches` for any outside recognizer that cancels in view.
    delaysTouchesEnded = false
    cancelsTouchesInView = false
  }

  // MARK: - Finding the views and recognizers involved

  static func isHostingView(_ view: UIView) -> Bool {
    return view is AnyExpoSwiftUIHostingView
  }

  /**
   The hosting view that contains the view, if any. SwiftUI puts its recognizers on the hosting
   controller's view, which is a subview of the hosting view.
   */
  static func hostingView(
    containing view: UIView?,
    isHostingView: @MainActor (UIView) -> Bool = ScrollPanTouchGate.isHostingView
  ) -> UIView? {
    var current = view
    while let view = current {
      if isHostingView(view) {
        return view
      }
      current = view.superview
    }
    return nil
  }

  /**
   A scroll view's own pan, the one that begins when the content starts to move.
   */
  static func isScrollViewPan(_ recognizer: UIGestureRecognizer) -> Bool {
    guard let scrollView = recognizer.view as? UIScrollView else {
      return false
    }
    return recognizer === scrollView.panGestureRecognizer
  }

  /**
   The recognizers that SwiftUI is still running inside a hosting view under the pan's scroll view.
   A nested scroll view's pan is left to UIKit, which already arbitrates between scroll views.
   */
  static func recognizersToCancel(
    among recognizers: [UIGestureRecognizer],
    when pan: UIGestureRecognizer,
    isHostingView: @MainActor (UIView) -> Bool = ScrollPanTouchGate.isHostingView
  ) -> [UIGestureRecognizer] {
    guard let scrollView = pan.view else {
      return []
    }
    return recognizers.filter { recognizer in
      guard recognizer.state == .began || recognizer.state == .changed, !(recognizer.view is UIScrollView) else {
        return false
      }
      guard let hostingView = hostingView(containing: recognizer.view, isHostingView: isHostingView) else {
        return false
      }
      return hostingView.isDescendant(of: scrollView)
    }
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

  // MARK: - Following the scroll view's pan

  /**
   Remembers the touch for every scroll view pan that tracks it and starts following that pan.
   */
  private func follow(_ touches: Set<UITouch>) {
    for touch in touches where Self.hostingView(containing: touch.view) != nil {
      for pan in touch.gestureRecognizers ?? [] where Self.isScrollViewPan(pan) {
        // Removing first keeps a single target on a pan that is followed more than once.
        pan.removeTarget(self, action: #selector(scrollViewPanDidChange(_:)))
        pan.addTarget(self, action: #selector(scrollViewPanDidChange(_:)))
        touchesByPan[ObjectIdentifier(pan), default: []].append(touch)
      }
    }
  }

  /**
   Disabling a recognizer that has begun cancels it, which is what UIKit does for the ones that
   have not begun yet.
   */
  @objc private func scrollViewPanDidChange(_ pan: UIGestureRecognizer) {
    let key = ObjectIdentifier(pan)
    switch pan.state {
    case .began:
      for touch in touchesByPan[key] ?? [] {
        for recognizer in Self.recognizersToCancel(among: touch.gestureRecognizers ?? [], when: pan) {
          recognizer.isEnabled = false
          recognizer.isEnabled = true
        }
      }
    case .ended, .cancelled, .failed:
      touchesByPan[key] = nil
    default:
      break
    }
  }

  // MARK: - UIGestureRecognizer

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesBegan(touches, with: event)
    follow(touches)
    state = .failed
  }
}
#endif
