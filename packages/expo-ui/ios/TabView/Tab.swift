// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct TabProps {
  var value: String = ""
  var label: String?
  var systemImage: String?
  var assetName: String?
}

// Marker view whose props are read by the enclosing TabView to build
// SwiftUI.Tab on iOS 18+. Falls back to .tabItem on iOS 17.
@ExpoView<TabProps>("Tab")
public struct TabComponent: View {
  public var body: some View {
    if #available(iOS 18.0, macOS 15.0, tvOS 18.0, *) {
      children
    } else {
      children
        .tabItem {
          if let assetName = props.assetName {
            if let label = props.label {
              Label(label, image: assetName)
            } else {
              Image(assetName)
            }
          } else if let label = props.label, let systemImage = props.systemImage {
            Label(label, systemImage: systemImage)
          } else if let label = props.label {
            Text(label)
          } else if let systemImage = props.systemImage {
            Image(systemName: systemImage)
          }
        }
        .applyExpoUIViewProps(props.base, appContext: appContext)
    }
  }
}
