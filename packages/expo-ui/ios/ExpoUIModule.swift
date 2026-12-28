// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

@ExpoModule("ExpoUI", classes: [ObservableState.self, WorkletCallback.self])
public final class ExpoUIModule: Module {
  @JS
  func completeRefresh(id: String) async {
    RefreshableManager.shared.completeRefresh(id: id)
  }

  @JS
  func withAnimation(
    animation: AnimationConfig?,
    body: WorkletCallback,
    completion: WorkletCallback?,
    completionCriteria: AnimationCompletionCriteriaType?
  ) async {
    let swiftUIAnimation = animation?.toSwiftUIAnimation()

    await MainActor.run {
      if let completion {
        if #available(iOS 17.0, tvOS 17.0, *) {
          let criteria: SwiftUI.AnimationCompletionCriteria =
            completionCriteria == .removed ? .removed : .logicallyComplete
          SwiftUI.withAnimation(swiftUIAnimation, completionCriteria: criteria) {
            body.invoke()
          } completion: {
            completion.invoke()
          }
          return
        }
      }

      SwiftUI.withAnimation(swiftUIAnimation) {
        body.invoke()
      }
    }
  }

  public func definition() -> ModuleDefinition {
    View(RNHostView.self)

    OnDestroy {
      // Clear all registered content origins when the module is destroyed
      ContentOriginRegistry.clearAll()

      Task { @MainActor in
        NamespaceRegistry.shared.removeAll()
      }
    }

    // MARK: - Views that apply common view modifiers internally

    View(HostView.self)
    View(TextView.self)

    // MARK: - Views that don't support common view modifiers

    View(SlotView.self)

    // MARK: - Expo UI Views

    ExpoUIView(ExpoUI.Button.self)
    ExpoUIView(ChartView.self)

    ExpoUIView(GaugeView.self)
    ExpoUIView(HStackView.self)
    ExpoUIView(ImageView.self)
    ExpoUIView(LabelView.self)

    ExpoUIView(ExpoUI.ProgressView.self)

    ExpoUIView(SpacerView.self)
    ExpoUIView(VStackView.self)
    ExpoUIView(ZStackView.self)
    ExpoUIView(RectangleView.self)
    ExpoUIView(RoundedRectangleView.self)
    ExpoUIView(EllipseView.self)
    ExpoUIView(UnevenRoundedRectangleView.self)
    ExpoUIView(CapsuleView.self)
    ExpoUIView(CircleView.self)
    ExpoUIView(DividerView.self)
    ExpoUIView(OverlayView.self)
    ExpoUIView(BackgroundView.self)
    ExpoUIView(MaskView.self)
    ExpoUIView(LinkView.self)
  }
}
