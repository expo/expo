// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct ToggleProps {
  public var isOn: Bool?
  public var label: String?
  public var systemImage: String?
  public var mostRecentEventCount: Int?
  var onIsOnChange: (ToggleChangeEvent) -> Void
}

@Record
struct ToggleChangeEvent {
  var isOn: Bool = false
  var eventCount: Int = 0
}

@ExpoView<ToggleProps>
public struct ToggleView: View {
  // Only used when `isOn` isn't passed.
  @State private var uncontrolled = false
  // Shown until JS has handled the change, then `isOn` is the source of truth again,
  // so JS stays in control of what the toggle shows and can refuse a change.
  @State private var pendingIsOn: Bool?
  @State private var eventCount = 0

  private var isOn: Bool {
    pendingIsOn ?? props.isOn ?? uncontrolled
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
        props.onIsOnChange(ToggleChangeEvent(isOn: newValue, eventCount: eventCount))
      }
    ))
    .onChange(of: props.mostRecentEventCount) { seenCount in
      if let seenCount, seenCount >= eventCount {
        pendingIsOn = nil
      }
    }
    .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private func makeToggle(isOn: Binding<Bool>) -> some View {
    if let systemImage = props.systemImage, let label = props.label {
      Toggle(label, systemImage: systemImage, isOn: isOn)
    } else if let label = props.label {
      Toggle(label, isOn: isOn)
    } else {
      Toggle(isOn: isOn) { children }
    }
  }
}
