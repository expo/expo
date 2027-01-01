// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

open class ToggleProps: UIBaseViewProps {
  @Field public var isOn: Bool?
  @Field public var label: String?
  @Field public var systemImage: String?
  @Field public var mostRecentEventCount: Int?
  var onIsOnChange = EventDispatcher()
}

public struct ToggleView: ExpoSwiftUI.View {
  @ObservedObject public var props: ToggleProps
  // Only used when `isOn` isn't passed.
  @State private var uncontrolled = false
  // Shown until JS has handled the change, then `isOn` is the source of truth again,
  // so JS stays in control of what the toggle shows and can refuse a change.
  @State private var pendingIsOn: Bool?
  @State private var eventCount = 0

  private var isOn: Bool {
    pendingIsOn ?? props.isOn ?? uncontrolled
  }

  public init(props: ToggleProps) {
    self.props = props
  }

  public var body: some View {
    makeToggle(isOn: Binding(
      get: { isOn },
      set: { newValue in
        guard newValue != isOn else {
          return
        }
        uncontrolled = newValue
        pendingIsOn = newValue
        eventCount += 1
        props.onIsOnChange([
          "isOn": newValue,
          "eventCount": eventCount
        ])
      }
    ))
    .onChange(of: props.mostRecentEventCount) { seenCount in
      if let seenCount, seenCount >= eventCount {
        pendingIsOn = nil
      }
    }
  }

  @ViewBuilder
  private func makeToggle(isOn: Binding<Bool>) -> some View {
    if let systemImage = props.systemImage, let label = props.label {
      Toggle(label, systemImage: systemImage, isOn: isOn)
    } else if let label = props.label {
      Toggle(label, isOn: isOn)
    } else {
      Toggle(isOn: isOn) { Children() }
    }
  }
}
