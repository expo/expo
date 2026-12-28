// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

@ExpoView<ExpoUIViewProps>
public struct ArrangementViewView: View {
  public var body: some View {
    content
      .applyExpoUIViewProps(props, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
// `ArrangementView` ships in the iOS 27.1 SDK (SwiftUICore 8.0.85). `compiler(>=6.4)` is not enough:
// Xcode 27.1 also ships the tvOS and macOS 27.0 SDKs (SwiftUICore 8.0.84) on the same Swift version.
#if canImport(SwiftUICore, _version: 8.0.85)
    if #available(iOS 27.1, macOS 27.1, tvOS 27.1, visionOS 27.1, *) {
      ArrangementView {
        primary
      } secondary: {
        secondary
      }
    } else {
      children
    }
#else
    children
#endif
  }

  private var primary: SlotView? {
    children.slot("primary")
  }

  private var secondary: SlotView? {
    children.slot("secondary")
  }
}
