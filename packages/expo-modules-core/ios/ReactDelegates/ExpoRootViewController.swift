// Copyright 2018-present 650 Industries. All rights reserved.

internal import React

/**
 Root view controller that applies the status bar state set from JavaScript.
 */
open class ExpoRootViewController: UIViewController {
  /// After changing this, call `setNeedsUpdateOfVerticalBarConfiguration()` on the root view controller.
  @objc
  public static var isVerticalBarDisabled = false

#if os(iOS)
  open override var preferredStatusBarStyle: UIStatusBarStyle {
    return RCTStatusBarAppearance.style
  }

  open override var prefersStatusBarHidden: Bool {
    return RCTStatusBarAppearance.hidden
  }

  open override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
    return RCTStatusBarAppearance.updateAnimation
  }
#endif

#if canImport(UIKit, _version: 9127.0.85)
  @available(iOS 27.1, tvOS 27.1, *)
  open override var preferredVerticalBarBehavior: UIVerticalBarBehavior {
    return Self.isVerticalBarDisabled ? .disabled : super.preferredVerticalBarBehavior
  }
#endif
}
