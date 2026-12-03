// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct NavigationStackViewProps {
  var path: [String]?
  var onPathChange: (NavigationStackPathChangeEvent) -> Void
}

@Record
struct NavigationStackPathChangeEvent {
  var path: [String] = []
}

@ExpoView<NavigationStackViewProps>
public struct NavigationStackView: View {
  @State private var uncontrolledPath: [String] = []

  private var pathBinding: Binding<[String]> {
    let props = props
    let uncontrolled = $uncontrolledPath
    return Binding(
      get: { props.path ?? uncontrolled.wrappedValue },
      set: { newPath in
        guard (props.path ?? uncontrolled.wrappedValue) != newPath else {
          return
        }
        if props.path == nil {
          uncontrolled.wrappedValue = newPath
        }
        props.onPathChange(NavigationStackPathChangeEvent(path: newPath))
      }
    )
  }

  public var body: some View {
    NavigationStack(path: pathBinding) {
      rootContent
        .navigationDestination(for: String.self) { value in
          children
            .slots("destination")
            .first { $0.extra("value", as: String.self) == value }
        }
    }
    .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var rootContent: some View {
    ForEach(children.withoutSlot("destination")) { $0 }
  }
}
