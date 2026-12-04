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

    // MARK: - Expo UI Views with AsyncFunctions

    ExpoUIView(SecureFieldView.self) {
      AsyncFunction("setText") { (view: SecureFieldView, text: String) in
        view.setText(text)
      }
      AsyncFunction("clear") { (view: SecureFieldView) in
        view.clear()
      }
      AsyncFunction("blur") { (view: SecureFieldView) in
        view.blur()
      }
      AsyncFunction("focus") { (view: SecureFieldView) in
        view.focus()
      }
    }
    ExpoUIView(TextFieldView.self) {
      AsyncFunction("setText") { (view: TextFieldView, text: String) in
        view.setText(text)
      }
      AsyncFunction("clear") { (view: TextFieldView) in
        view.clear()
      }
      AsyncFunction("blur") { (view: TextFieldView) in
        view.blur()
      }
      AsyncFunction("focus") { (view: TextFieldView) in
        view.focus()
      }
      AsyncFunction("setSelection") { (view: TextFieldView, start: Int, end: Int) in
        view.setSelection(start: start, end: end)
      }
    }
    ExpoUIView(ShareLinkView.self) {
      AsyncFunction("setItem") { (view: ShareLinkView, url: String?) in
        guard let url, let validURL = URL(string: url) else {
          view.rejectContinuation()
          return
        }
        view.resolveContinuation(validURL)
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
