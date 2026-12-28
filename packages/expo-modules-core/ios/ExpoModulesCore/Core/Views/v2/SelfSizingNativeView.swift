// Copyright 2026-present 650 Industries. All rights reserved.

/// A UIKit view of Expo Modules v2 whose size only the view knows, on the main thread, like a view that shows a UIKit
/// control. Yoga sizes the view with its `intrinsicContentSize`:
///
///     @ExpoView<ButtonProps>
///     final class ButtonView: ExpoNativeView, SelfSizingNativeView {
///       private let button = UIButton(configuration: .filled())
///
///       override init(frame: CGRect) {
///         super.init(frame: frame)
///         button.autoresizingMask = [.flexibleWidth, .flexibleHeight]
///         addSubview(button)
///       }
///
///       override var intrinsicContentSize: CGSize {
///         return button.intrinsicContentSize
///       }
///
///       func didUpdateProps(_ diff: ButtonProps.Diff) {
///         button.configuration?.title = props.title
///         invalidateIntrinsicContentSize()
///       }
///     }
///
/// Override `intrinsicContentSize`, and call `invalidateIntrinsicContentSize()` when it changes. Core sends the size to
/// the shadow node of the view when the view is mounted and when the size is invalidated. React Native then lays out
/// the tree again with it on the main thread, without a React render, so the frame shows the view at its new size.
/// Before the view is mounted, the size is 0. A dimension without an intrinsic size (`UIView.noIntrinsicMetric`) is 0.
/// Yoga uses the size only for a dimension that the style and the parent leave open: a width or a height in the style
/// wins, and a view that stretches keeps the width of the parent. Yoga adds the padding and the borders of the style to
/// the size.
///
/// The size must not depend on the bounds of the view. Yoga sets the bounds from the size, so such a view can change
/// its size again and again. The view is a leaf of the Yoga tree: Yoga doesn't lay out its children. When the size
/// comes only from the props, like the size of a text that wraps to the available width, adopt
/// ``MeasurableNativeView`` instead: Yoga gets that size in the first layout. A view type that adopts both protocols
/// is measured with ``MeasurableNativeView/measure(_:constraints:)``.
public protocol SelfSizingNativeView: AnyNativeUIKitView {}

extension SelfSizingNativeView {
  public nonisolated static var _reportsIntrinsicContentSize: Bool {
    return true
  }
}
