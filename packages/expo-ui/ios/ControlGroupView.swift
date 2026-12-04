// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct ControlGroupViewProps {
  var label: String?
  var systemImage: String?
}

@ExpoView<ControlGroupViewProps>
public struct ControlGroupView: View {
  public var body: some View {
    content
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
    if #available(iOS 15.0, macOS 12.0, tvOS 17.0, *) {
      if #available(iOS 16.0, macOS 13.0, tvOS 17.0, *) {
        let labelContent = children.slot("label")

        if let systemImage = props.systemImage, let label = props.label {
          ControlGroup(label, systemImage: systemImage) { children }
        } else if let labelContent {
          ControlGroup { children } label: { labelContent }
        } else if let label = props.label {
          ControlGroup(label) { children }
        } else {
          ControlGroup { children }
        }
      } else {
        ControlGroup { children }
      }
    }
  }
}
