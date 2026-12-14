// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@Union
internal enum PickerSelection: Equatable {
  case string(String)
  case number(Double)

  var hashableValue: AnyHashable {
    switch self {
    case .string(let value):
      return value
    case .number(let value):
      return value
    }
  }
}

@ViewProps(extending: ExpoUIViewProps.self)
public struct PickerProps {
  var label: String?
  var systemImage: String?
  var selection: PickerSelection?
  var onSelectionChange: (PickerSelectionChangeEvent) -> Void
}

@Record
struct PickerSelectionChangeEvent {
  var selection: PickerSelection?
}

@ExpoView<PickerProps>
public struct PickerView: View {
  @State var selection: AnyHashable?
  @State private var previousSelection: AnyHashable?

  @ViewBuilder
  private func makePicker() -> some View {
    let content = children.slot("content")
    let labelContent = children.slot("label")

    if let systemImage = props.systemImage, let label = props.label {
      Picker(label, systemImage: systemImage, selection: $selection) { content }
    } else if let labelContent {
      Picker(selection: $selection) { content } label: { labelContent }
    } else if let label = props.label {
      Picker(label, selection: $selection, content: { content })
    }
  }

  public var body: some View {
    makePicker()
      .onChange(of: selection) { newValue in
        guard let newValue, newValue != previousSelection else { return }
        previousSelection = newValue
        if let stringValue = newValue as? String {
          props.onSelectionChange(PickerSelectionChangeEvent(selection: .string(stringValue)))
        } else if let doubleValue = newValue as? Double {
          props.onSelectionChange(PickerSelectionChangeEvent(selection: .number(doubleValue)))
        }
      }
      .onChange(of: props.selection) { newValue in
        let newSelection = newValue?.hashableValue
        previousSelection = newSelection
        selection = newSelection
      }
      .onAppear {
        let initialSelection = props.selection?.hashableValue
        previousSelection = initialSelection
        selection = initialSelection
      }
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }
}
