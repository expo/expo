// Copyright 2015-present 650 Industries. All rights reserved.

import UIKit
import ExpoModulesCore

/**
 This class is based on https://gist.github.com/darrarski/29a2a4515508e385c90b3ffe6f975df7
 */
final class BlurEffectView: UIVisualEffectView {
  @Clamping(lowerBound: 0.01, upperBound: 1)
  var intensity: Double = 0.5 {
    didSet {
      // Move the paused animator instead of making a new one. A new animator for each change makes UIKit look up
      // the previous animator for each backdrop key path, which blocks the main thread when intensity is animated.
      if !needsEffectUpdate, let animator, animator.state == .active {
        animator.fractionComplete = CGFloat(intensity)
      } else {
        setNeedsEffectUpdate()
      }
    }
  }

  var tint: TintStyle = .light {
    didSet {
      visualEffect = UIBlurEffect(style: tint.toBlurEffect())
    }
  }

  private var visualEffect: UIVisualEffect = UIBlurEffect(style: TintStyle.default.toBlurEffect()) {
    didSet {
      setNeedsEffectUpdate()
    }
  }
  private var animator: UIViewPropertyAnimator?
  private var needsEffectUpdate = true

  init() {
    super.init(effect: nil)
  }

  required init?(coder aDecoder: NSCoder) { nil }

  deinit {
    animator?.stopAnimation(true)
  }

  // UIKit skips `draw(_:)` while the view is 0×0 and does not call it again when the view gets a size, which happens
  // when SwiftUI hosts the view, for example in `MaskedView`. Request the draw after layout.
  override func layoutSubviews() {
    super.layoutSubviews()

    if needsEffectUpdate, !bounds.isEmpty {
      setNeedsDisplay()
    }
  }

  // Make the animator here, not in `layoutSubviews()`. A navigation push lays out the new screen with UIView animations
  // disabled, and an animator made then shows the full effect whatever its `fractionComplete`. UIKit also removes the
  // paused animation when the view leaves the window or the app goes to the background. In practice it draws the view
  // again on return, so apply the effect on every draw to restore it.
  override func draw(_ rect: CGRect) {
    super.draw(rect)

    needsEffectUpdate = false
    updateEffect()
  }

  private func setNeedsEffectUpdate() {
    needsEffectUpdate = true
    setNeedsLayout()
  }

  private func updateEffect() {
    // BlurView intensity relies on running an animation and making it partially complete. This means that there
    // is a continually running animation, which makes detox hang (it waits for the animation to finish indefinitely).
    // We can detect if detoxServer is running and in that case replace smooth intensity value with an on/off behaviour.
    if isDetoxPresent() {
      effect = intensity > 0 ? visualEffect : nil
      return
    }

    effect = nil
    animator?.stopAnimation(true)
    animator = UIViewPropertyAnimator(duration: 1, curve: .linear) { [unowned self] in
      self.effect = visualEffect
    }
    animator?.fractionComplete = CGFloat(intensity)
  }
}

private func isDetoxPresent() -> Bool {
  let args = ProcessInfo.processInfo.arguments

  return args.contains("-detoxServer") && args.contains("-detoxSessionId")
}

/**
 Property wrapper clamping the value between an upper and lower bound
 */
@propertyWrapper
struct Clamping<Value: Comparable> {
  var wrappedValue: Value

  init(wrappedValue: Value, lowerBound: Value, upperBound: Value) {
    self.wrappedValue = max(lowerBound, min(upperBound, wrappedValue))
  }
}
