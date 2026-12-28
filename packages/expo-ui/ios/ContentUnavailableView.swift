// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

@ViewProps(extending: ExpoUIViewProps.self)
public struct ContentUnavailableViewProps {
  var title: String = ""
  var systemImage: String = ""
  var description: String = ""
}

@ExpoView<ContentUnavailableViewProps>
public struct ContentUnavailableView: View {
  public var body: some View {
    contentUnavailable
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var contentUnavailable: some View {
    if #available(iOS 17.0, tvOS 17.0, *) {
      SwiftUI.ContentUnavailableView {
        Label(props.title, systemImage: props.systemImage)
      } description: {
        Text(props.description)
      } actions: {
        if let actions = children.slot("actions") {
          actions
        }
      }
    }
  }
}
