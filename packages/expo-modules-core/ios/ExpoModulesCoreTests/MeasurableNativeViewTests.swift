// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

@testable import ExpoModulesCore

@ViewProps
private struct LabelProps {
  var text = ""
  var lineHeight: Double = 20
}

/// Lays out the text in lines no wider than the maximum width, with 10 points for each character. The height is
/// rounded up to whole pixels.
@ExpoView<LabelProps>
private final class MeasuredLabelView: ExpoNativeView, MeasurableNativeView {
  nonisolated static func measure(_ props: LabelProps, constraints: ViewMeasureConstraints) -> CGSize {
    let width = Double(props.text.count) * 10
    let lines = max(1, (width / constraints.maximumSize.width).rounded(.up))
    let height = lines * props.lineHeight * constraints.fontSizeMultiplier
    return CGSize(
      width: min(width, constraints.maximumSize.width),
      height: (height * constraints.displayScale).rounded(.up) / constraints.displayScale
    )
  }
}

@ExpoView<LabelProps>
private final class UnmeasuredLabelView: ExpoNativeView {}

@Suite
@MainActor
struct MeasurableNativeViewTests {
  @Test
  func `only a measurable view type gives core a measure function`() {
    // Core gets the function through `AnyNativeView`, as `ExpoNativeView.registerComponent` does.
    let measuredType: any AnyNativeView.Type = MeasuredLabelView.self
    let unmeasuredType: any AnyNativeView.Type = UnmeasuredLabelView.self

    #expect(measuredType._makeContentMeasurer() != nil)
    #expect(unmeasuredType._makeContentMeasurer() == nil)
  }

  @Test
  func `yoga sizes a registered measurable view from its props`() throws {
    let descriptor = makeMeasuredLabelDescriptor()
    let maximumSize = CGSize(width: 60, height: CGFloat.infinity)

    // Without decoded props, the view is measured with the default props.
    #expect(descriptor.layoutSize(maximumSize: maximumSize) == CGSize(width: 0, height: 20))

    // 110 points of text in lines of 60 points.
    try update(descriptor, "{ text: 'Hello world', lineHeight: 18 }")
    #expect(descriptor.layoutSize(maximumSize: maximumSize) == CGSize(width: 60, height: 36))

    // The padding is outside of the measured size, so the lines are 50 points wide.
    try update(descriptor, "{ padding: 5 }")
    #expect(descriptor.layoutSize(maximumSize: maximumSize) == CGSize(width: 60, height: 64))

    // A width in the style limits the content too.
    try update(descriptor, "{ padding: 0, width: 40 }")
    #expect(descriptor.layoutSize(maximumSize: maximumSize) == CGSize(width: 40, height: 54))
  }

  @Test
  func `a measurable view gets the font size multiplier and the display scale of the layout`() throws {
    let descriptor = makeMeasuredLabelDescriptor()
    try update(descriptor, "{ text: 'Hello', lineHeight: 18 }")

    // A line of 18 * 1.0625 = 19.125 points is 38.25 pixels at 2 pixels a point, so it's rounded up to 39 pixels.
    let size = descriptor.layoutSize(
      maximumSize: CGSize(width: 60, height: CGFloat.infinity),
      fontSizeMultiplier: 1.0625,
      displayScale: 2
    )
    #expect(size == CGSize(width: 50, height: 19.5))
  }

  private func makeMeasuredLabelDescriptor() -> EXTestNewComponentDescriptor {
    let componentName = ExpoNativeView.packageComponentName(
      packageName: "measurable-view-tests",
      viewName: "MeasuredLabelView"
    )
    ExpoNativeView.registerComponent(MeasuredLabelView.self, componentName: componentName)
    return EXTestNewComponentDescriptor(viewClass: MeasuredLabelView.self)
  }

  private func update(_ descriptor: EXTestNewComponentDescriptor, _ source: String) throws {
    // The test runs everything on the main thread, so the descriptor doesn't leave it.
    nonisolated(unsafe) let descriptor = descriptor
    try JavaScriptActor.assumeIsolated {
      let runtime = JavaScriptRuntime()
      let props = try runtime.eval("(\(source))")
      runtime.withUnsafePointee { runtimePointer in
        props.withUnsafePointee { propsPointer in
          _ = descriptor.update(runtime: runtimePointer, props: propsPointer)
        }
      }
    }
  }
}
