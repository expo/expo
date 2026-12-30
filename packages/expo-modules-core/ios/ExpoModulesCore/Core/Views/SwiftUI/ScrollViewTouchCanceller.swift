// Copyright 2026-present 650 Industries. All rights reserved.

#if os(iOS)
// Also brings in the subclass header, required to set `state` from the touch callbacks.
import UIKit.UIGestureRecognizerSubclass

/**
 Cancels SwiftUI's gesture recognizers on a touch when the pan of a scroll view above the host begins
 on that touch. UIKit does that by itself, except in a sheet: there SwiftUI's recognizer stays active
 while the scroll view scrolls, and a SwiftUI button fires when the finger lifts.

 SwiftUI does not list its recognizers in `gestureRecognizers` of the hosting view. They are only
 reachable from the touch, so this recognizer records the touches that start in the host. It never
 begins, and it never delays or cancels touches.
 */
internal final class ScrollViewTouchCanceller: UIGestureRecognizer {
  private weak var contentView: UIView?
  private let activeTouches = NSHashTable<UITouch>.weakObjects()
  private let scrollViewPans = NSHashTable<UIPanGestureRecognizer>.weakObjects()

  init(contentView: UIView) {
    self.contentView = contentView
    super.init(target: nil, action: nil)
    cancelsTouchesInView = false
    delaysTouchesEnded = false
  }

  /**
   Observes the pans of the scroll views above `view`. Call it each time `view` moves to a window.
   */
  func observeScrollViews(above view: UIView) {
    stopObservingScrollViews()
    var current = view.superview
    while let ancestor = current {
      if let pan = (ancestor as? UIScrollView)?.panGestureRecognizer {
        pan.addTarget(self, action: #selector(scrollViewPanChanged(_:)))
        scrollViewPans.add(pan)
      }
      current = ancestor.superview
    }
  }

  func stopObservingScrollViews() {
    for pan in scrollViewPans.allObjects {
      pan.removeTarget(self, action: #selector(scrollViewPanChanged(_:)))
    }
    scrollViewPans.removeAllObjects()
  }

  @objc
  private func scrollViewPanChanged(_ pan: UIPanGestureRecognizer) {
    guard pan.state == .began, pan.cancelsTouchesInView, let contentView else {
      return
    }
    for touch in activeTouches.allObjects {
      guard let recognizers = touch.gestureRecognizers, recognizers.contains(pan) else {
        continue
      }
      for recognizer in recognizers where recognizer.view === contentView
      && (recognizer.state == .began || recognizer.state == .changed) {
        // Disabling a recognizer cancels it.
        recognizer.isEnabled = false
        recognizer.isEnabled = true
      }
    }
  }

  // MARK: - UIGestureRecognizer

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesBegan(touches, with: event)
    for touch in activeTouches.allObjects where touch.phase == .ended || touch.phase == .cancelled {
      activeTouches.remove(touch)
    }
    for touch in touches {
      activeTouches.add(touch)
    }
    state = .failed
  }
}
#endif
