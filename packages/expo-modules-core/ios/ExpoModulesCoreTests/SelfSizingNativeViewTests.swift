// Copyright 2026-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoModulesCore

@ViewProps
private struct ButtonProps {
  var title = ""
}

@ExpoView<ButtonProps>
private final class SelfSizingButtonView: ExpoNativeView, SelfSizingNativeView {}

@ExpoView<ButtonProps>
private final class FixedButtonView: ExpoNativeView {}

@Suite
@MainActor
struct SelfSizingNativeViewTests {
  @Test
  func `only a self-sizing view type reports its intrinsic content size`() {
    // Core reads the flag through `AnyNativeView`, as `ExpoNativeView.registerComponent` does.
    let selfSizingType: any AnyNativeView.Type = SelfSizingButtonView.self
    let fixedType: any AnyNativeView.Type = FixedButtonView.self
    // `#expect` can't expand a static member that it reads through a metatype.
    let selfSizingTypeReports = selfSizingType._reportsIntrinsicContentSize
    let fixedTypeReports = fixedType._reportsIntrinsicContentSize

    #expect(selfSizingTypeReports)
    #expect(!fixedTypeReports)
  }

  @Test
  func `yoga sizes a registered self-sizing view with its intrinsic content size`() {
    let componentName = ExpoNativeView.packageComponentName(
      packageName: "self-sizing-view-tests",
      viewName: "SelfSizingButtonView"
    )
    ExpoNativeView.registerComponent(SelfSizingButtonView.self, componentName: componentName)
    let descriptor = EXTestNewComponentDescriptor(viewClass: SelfSizingButtonView.self)
    let maximumSize = CGSize(width: 100, height: CGFloat.infinity)
    let contentSize = CGSize(width: 40, height: 20)

    // Before the view reports its size, the size is 0.
    #expect(descriptor.layoutSize(maximumSize: maximumSize) == .zero)
    #expect(descriptor.layoutSize(maximumSize: maximumSize, intrinsicContentSize: contentSize) == contentSize)

    // A size larger than the maximum is clamped to it.
    #expect(
      descriptor.layoutSize(maximumSize: CGSize(width: 30, height: 30), intrinsicContentSize: contentSize)
        == CGSize(width: 30, height: 20)
    )

    // Yoga adds the padding to the size.
    descriptor.update(dynamicProps: ["padding": 5])
    #expect(
      descriptor.layoutSize(maximumSize: maximumSize, intrinsicContentSize: contentSize)
        == CGSize(width: 50, height: 30)
    )

    // A width in the style wins.
    descriptor.update(dynamicProps: ["padding": 0, "width": 60])
    #expect(
      descriptor.layoutSize(maximumSize: maximumSize, intrinsicContentSize: contentSize)
        == CGSize(width: 60, height: 20)
    )
  }
}
