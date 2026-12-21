// Copyright 2026-present 650 Industries. All rights reserved.

import CoreGraphics

/// A UIKit view of Expo Modules v2 whose size comes from its props, like a text label. Yoga measures the view with
/// ``measure(_:constraints:)``, so a view without a width or a height in its style fits its content:
///
///     @ExpoView<LabelProps>
///     final class LabelView: ExpoNativeView, MeasurableNativeView {
///       nonisolated static func measure(_ props: LabelProps, constraints: ViewMeasureConstraints) -> CGSize {
///         let font = UIFont.systemFont(ofSize: props.fontSize * constraints.fontSizeMultiplier)
///         return NSAttributedString(string: props.text, attributes: [.font: font])
///           .boundingRect(with: constraints.maximumSize, options: .usesLineFragmentOrigin, context: nil)
///           .size
///       }
///     }
///
/// The view is a leaf of the Yoga tree: Yoga doesn't lay out its children. The measured size is the size of the
/// content, so Yoga adds the padding and the borders of the view's style to it. A SwiftUI view can't adopt it,
/// because SwiftUI lays out the view and its children in the `Host`, not Yoga.
public protocol MeasurableNativeView: AnyNativeUIKitView {
  /// Returns the size of the view's content for the given props, within the given constraints. Yoga calls it on the
  /// thread that lays out the tree: the JavaScript thread, or the main thread for synchronous updates. It can call it
  /// more than once in one layout, and on two threads at the same time. So it must be thread-safe, and it must not
  /// access the views. A size outside of the constraints is clamped to them, and a dimension that isn't finite is 0.
  /// Yoga rounds the frame of the view out to whole pixels, so the frame is never smaller than the size.
  ///
  /// Yoga measures the view again when its props or its layout style change, or when the maximum size changes. After
  /// the text size in the system settings changes, Yoga measures the view again at the next layout of the tree. So the
  /// size must depend only on the props and the constraints. Draw the content the same way as `measure` measures it,
  /// with the view's `fontSizeMultiplier`, or the content doesn't fit the frame of the view.
  nonisolated static func measure(_ props: Props, constraints: ViewMeasureConstraints) -> CGSize
}

extension MeasurableNativeView {
  /// `@inlinable`, so the measure function is specialized for the view type in the module that declares the view.
  @inlinable
  public nonisolated static func _makeContentMeasurer() -> _ViewContentMeasurer? {
    // The metatype isn't `Sendable`, but the function uses only its nonisolated `measure`.
    nonisolated(unsafe) let viewType = Self.self

    return { decodedPropsPointer, maximumSize, fontSizeMultiplier in
      let constraints = ViewMeasureConstraints(maximumSize: maximumSize, fontSizeMultiplier: fontSizeMultiplier)
      if let decodedProps = decodedViewProps(Props.self, at: decodedPropsPointer) {
        return viewType.measure(decodedProps.props, constraints: constraints)
      }
      // No props of the view were decoded yet, so all props have their defaults.
      return viewType.measure(Props(), constraints: constraints)
    }
  }
}

/// The constraints of a measurement of a ``MeasurableNativeView``.
public struct ViewMeasureConstraints: Sendable, Equatable {
  /// The largest size of the content. A dimension without a limit is `.infinity`. A dimension that the layout sets
  /// exactly is that dimension.
  public let maximumSize: CGSize

  /// The multiplier of font sizes for the text size that the user chose in the system settings. React Native's text
  /// multiplies its font sizes by it, unless its `allowFontScaling` prop is `false`.
  public let fontSizeMultiplier: CGFloat

  public init(maximumSize: CGSize, fontSizeMultiplier: CGFloat = 1) {
    self.maximumSize = maximumSize
    self.fontSizeMultiplier = fontSizeMultiplier
  }
}

/// Measures the content of a view for Yoga: the arguments are the unretained decoded props (or `nil` before the
/// first decode), the maximum size and the font size multiplier.
/// Framework-internal (leading underscore): the component descriptor of a ``MeasurableNativeView`` calls it.
public typealias _ViewContentMeasurer = @Sendable (UnsafeRawPointer?, CGSize, CGFloat) -> CGSize
