// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct LabeledContentProps {
  var label: String?
}

@ExpoView<LabeledContentProps>
public struct LabeledContentView: View {
  public var body: some View {
    labeledContent
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var labeledContent: some View {
    if #available(iOS 16.0, tvOS 16.0, *) {
      if hasCustomLabel {
        LabeledContent {
          contentChildren
        } label: {
          customLabelContent
        }
      } else {
        LabeledContent(props.label ?? "") {
          contentChildren
        }
      }
    }
  }

  private var hasCustomLabel: Bool {
    children.slot("label") != nil
  }

  @ViewBuilder
  private var contentChildren: some View {
    if let content = children.slot("content") {
      content
    }
  }

  @ViewBuilder
  private var customLabelContent: some View {
    if let labelContent = children.slot("label") {
      labelContent
    }
  }
}
