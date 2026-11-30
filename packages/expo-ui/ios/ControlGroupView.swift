// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

internal final class ControlGroupViewProps: UIBaseViewProps {
  @Field var label: String?
  @Field var systemImage: String?
}

internal struct ControlGroupView: ExpoSwiftUI.View {
  @ObservedObject var props: ControlGroupViewProps

  var body: some View {
    if #available(iOS 15.0, macOS 12.0, tvOS 17.0, *) {
      if #available(iOS 16.0, macOS 13.0, tvOS 17.0, *) {
        let labelContent = props.children?.slot("label")

        if let systemImage = props.systemImage, let label = props.label {
          ControlGroup { Children() } label: { Label(label, symbol: systemImage) }
        } else if let labelContent {
          ControlGroup { Children() } label: { labelContent }
        } else if let label = props.label {
          ControlGroup(label) { Children() }
        } else {
          ControlGroup { Children() }
        }
      } else {
        ControlGroup { Children() }
      }
    }
  }
}
