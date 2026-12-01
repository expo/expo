// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct SyncToggleProps {
  var isOn: ObservableState?
  var label: String?
  var systemImage: String?
  var onIsOnChangeSync: WorkletCallback?
}

@ExpoView<SyncToggleProps>
public struct SyncToggleView: View {
  public var body: some View {
    content
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
    if let state = props.isOn {
      StatefulToggle(state: state, props: props)
    }
  }
}

private struct StatefulToggle: View {
  @ObservedObject var state: ObservableState
  let props: SyncToggleProps

  var body: some View {
    let isOn = state.binding(false)
    Group {
      if let systemImage = props.systemImage, let label = props.label {
        Toggle(label, systemImage: systemImage, isOn: isOn)
      } else {
        Toggle(props.label ?? "", isOn: isOn)
      }
    }
    .onChange(of: state.value as? Bool) { newValue in
      if let newValue {
        props.onIsOnChangeSync?.invoke(arguments: [newValue])
      }
    }
  }
}
