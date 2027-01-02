// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

internal enum TextFieldAxis: String, Enumerable {
  case horizontal
  case vertical
}

@Record
internal struct TextChangeEvent {
  var value: String = ""
}

@Record
internal struct FocusChangeEvent {
  var value: Bool = false
}

@Record
internal struct TextSelectionChangeEvent {
  var start: Int = 0
  var end: Int = 0
}

@ViewProps(extending: ExpoUIViewProps.self)
public struct TextFieldProps {
  var text: ObservableState?
  var selection: ObservableState?
  var maxLength: Int?
  var autoFocus: Bool = false
  var placeholder: String = ""
  var axis: TextFieldAxis = .horizontal
  var onTextChangeSync: WorkletCallback?
  var onTextChange: (TextChangeEvent) -> Void
  var onFocusChange: (FocusChangeEvent) -> Void
  var onSelectionChange: (TextSelectionChangeEvent) -> Void
}

@ViewState
public final class TextFieldState: ViewState<TextFieldProps>, ExpoSwiftUI.FocusableView {
  let fallbackText = ObservableState(value: "")
  let fallbackSelection = ObservableState(value: ["start": 0, "end": 0])
  @Published var isFocused = false
  var lastTypedText: String?

  var effectiveText: ObservableState {
    props.text ?? fallbackText
  }

  var effectiveSelection: ObservableState {
    props.selection ?? fallbackSelection
  }

  @JS
  func setText(_ text: String) {
    effectiveText.value = text
  }

  @JS
  func clear() {
    effectiveText.value = ""
  }

  @JS
  func focus() {
    isFocused = true
  }

  @JS
  func blur() {
    isFocused = false
  }

  @JS
  func setSelection(start: Int, end: Int) {
    let text = (effectiveText.value as? String) ?? ""
    let lower = max(0, min(min(start, end), text.count))
    let upper = max(0, min(max(start, end), text.count))
    effectiveSelection.value = ["start": lower, "end": upper]
  }

  public func forceResignFirstResponder() {
    if isFocused {
#if os(macOS)
      NSApplication.shared.keyWindow?.makeFirstResponder(nil)
#else
      UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
#endif
    }

    isFocused = false
  }
}

@ExpoView<TextFieldProps, TextFieldState>
public struct TextFieldView: View {
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize
  @FocusState private var isFocused: Bool

  private var promptText: Text? {
    guard let slot = children.slot("placeholder") else { return nil }
    return slot.props.children?
      .compactMap { ($0.childView as? TextView)?.buildText(dynamicTypeSize: dynamicTypeSize) }
      .first
  }

  public var body: some View {
    content
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
#if !os(tvOS)
    if #available(iOS 18.0, macOS 15.0, *) {
      StatefulSelectableTextField(
        textState: state.effectiveText,
        selection: state.effectiveSelection,
        props: props,
        viewState: state,
        isFocused: $isFocused,
        promptText: promptText
      )
    } else {
      StatefulTextField(
        textState: state.effectiveText,
        props: props,
        viewState: state,
        isFocused: $isFocused,
        promptText: promptText
      )
    }
#else
    StatefulTextField(
      textState: state.effectiveText,
      props: props,
      viewState: state,
      isFocused: $isFocused,
      promptText: promptText
    )
#endif
  }
}

private func extractInt(_ raw: Any?, _ key: String) -> Int? {
  guard let dict = raw as? NSDictionary, let value = dict[key] as? NSNumber else {
    return nil
  }
  return value.intValue
}

extension String {
  /// The longest prefix whose UTF-16 length is at most `maxCount`, cut between characters.
  /// `maxLength` counts UTF-16 code units, as React Native's `TextInput` and the Android and
  /// web text fields of this package do.
  func prefix(utf16Count maxCount: Int) -> String {
    var result = ""
    var count = 0
    for character in self {
      count += character.utf16.count
      if count > maxCount {
        break
      }
      result.append(character)
    }
    return result
  }
}

private struct StatefulTextField: View {
  @ObservedObject var textState: ObservableState
  let props: TextFieldProps
  @ObservedObject var viewState: TextFieldState
  @FocusState.Binding var isFocused: Bool
  let promptText: Text?

  private var swiftUIAxis: Axis {
    props.axis == .vertical ? .vertical : .horizontal
  }

  private var textBinding: Binding<String> {
    Binding(
      get: { (textState.value as? String) ?? "" },
      set: { newValue in
        let current = (textState.value as? String) ?? ""
        guard newValue != current else { return }
        viewState.lastTypedText = newValue
        textState.value = newValue
        let text = props.maxLength.map { newValue.prefix(utf16Count: $0) } ?? newValue
        guard text != current else { return }
        props.onTextChange(TextChangeEvent(value: text))
      }
    )
  }

  @ViewBuilder
  var textField: some View {
    if #available(iOS 16.0, tvOS 16.0, *) {
      TextField(
        promptText == nil ? props.placeholder : "",
        text: textBinding,
        prompt: promptText,
        axis: swiftUIAxis
      )
      .focused($isFocused)
    } else {
      TextField(
        promptText == nil ? props.placeholder : "",
        text: textBinding,
        prompt: promptText
      )
      .focused($isFocused)
    }
  }

  var body: some View {
    textField
      .onAppear {
        if props.autoFocus {
          isFocused = true
        }
      }
      .onChange(of: textState.value as? String) { newValue in
        guard let str = newValue, str == viewState.lastTypedText else { return }
        if let max = props.maxLength, str.utf16.count > max {
          let cut = str.prefix(utf16Count: max)
          viewState.lastTypedText = cut
          textState.value = cut
          return
        }
        viewState.lastTypedText = nil
        props.onTextChangeSync?.invoke(arguments: [str])
      }
      .onChange(of: viewState.isFocused) { newValue in
        isFocused = newValue
      }
      .onChange(of: isFocused) { newValue in
        viewState.isFocused = newValue
        props.onFocusChange(FocusChangeEvent(value: newValue))
      }
  }
}

#if !os(tvOS)
@available(iOS 18.0, macOS 15.0, *)
private struct StatefulSelectableTextField: View {
  @ObservedObject var textState: ObservableState
  @ObservedObject var selection: ObservableState
  let props: TextFieldProps
  @ObservedObject var viewState: TextFieldState
  @FocusState.Binding var isFocused: Bool
  let promptText: Text?

  @State private var localSelection: SwiftUI.TextSelection?

  private var swiftUIAxis: Axis {
    props.axis == .vertical ? .vertical : .horizontal
  }

  private var textBinding: Binding<String> {
    Binding(
      get: { (textState.value as? String) ?? "" },
      set: { newValue in
        let current = (textState.value as? String) ?? ""
        guard newValue != current else { return }
        viewState.lastTypedText = newValue
        textState.value = newValue
        let text = props.maxLength.map { newValue.prefix(utf16Count: $0) } ?? newValue
        guard text != current else { return }
        props.onTextChange(TextChangeEvent(value: text))
      }
    )
  }

  // SwiftUI can throw an out-of-bounds exception when selection becomes invalid after text is changed programmatically.
  // Resetting to nil avoids passing SwiftUI the stale selection.
  // https://github.com/expo/expo/issues/47434
  // https://github.com/expo/expo/issues/48274
  // https://github.com/swiftlang/swift/issues/82359#issuecomment-3038538035
  private var clampedSelectionBinding: Binding<SwiftUI.TextSelection?> {
    Binding(
      get: {
        guard let selection = localSelection,
              case let .selection(range) = selection.indices else {
          return localSelection
        }
        let text = (textState.value as? String) ?? ""
        if range.lowerBound > text.endIndex || range.upperBound > text.endIndex {
          return nil
        }
        return localSelection
      },
      set: { localSelection = $0 }
    )
  }

  var body: some View {
    TextField(
      promptText == nil ? props.placeholder : "",
      text: textBinding,
      selection: clampedSelectionBinding,
      prompt: promptText,
      axis: swiftUIAxis
    )
    .focused($isFocused)
    .onAppear {
      if props.autoFocus {
        isFocused = true
      }
    }
    .onChange(of: localSelection) { newSel in
      let text = (textState.value as? String) ?? ""
      var start = text.count
      var end = text.count
      if let sel = newSel, case let .selection(range) = sel.indices {
        let clampedLower = range.lowerBound < text.endIndex ? range.lowerBound : text.endIndex
        let clampedUpper = range.upperBound < text.endIndex ? range.upperBound : text.endIndex
        start = text.distance(from: text.startIndex, to: clampedLower)
        end = text.distance(from: text.startIndex, to: clampedUpper)
      }
      let prevStart = extractInt(selection.value, "start")
      let prevEnd = extractInt(selection.value, "end")
      if prevStart == start && prevEnd == end { return }
      selection.value = ["start": start, "end": end]
      props.onSelectionChange(TextSelectionChangeEvent(start: start, end: end))
    }
    .onChange(of: textState.value as? String) { newValue in
      guard let str = newValue, str == viewState.lastTypedText else {
        // The text was replaced from JS; drop the selection so indices built for the old string are never validated against the new one.
        localSelection = nil
        return
      }
      if let max = props.maxLength, str.utf16.count > max {
        let cut = str.prefix(utf16Count: max)
        viewState.lastTypedText = cut
        textState.value = cut
        return
      }
      viewState.lastTypedText = nil
      props.onTextChangeSync?.invoke(arguments: [str])
    }
    .onChange(of: viewState.isFocused) { newValue in
      isFocused = newValue
    }
    .onChange(of: isFocused) { newValue in
      viewState.isFocused = newValue
      props.onFocusChange(FocusChangeEvent(value: newValue))
    }
    .onChange(of: selection.value as? NSDictionary) { _ in
      guard let start = extractInt(selection.value, "start"),
            let end = extractInt(selection.value, "end") else { return }
      let text = (textState.value as? String) ?? ""
      let lower = max(0, min(min(start, end), text.count))
      let upper = max(0, min(max(start, end), text.count))
      let startIdx = text.index(text.startIndex, offsetBy: lower)
      let endIdx = text.index(text.startIndex, offsetBy: upper)
      let newSel = SwiftUI.TextSelection(range: startIdx..<endIdx)
      if localSelection != newSel {
        localSelection = newSel
      }
    }
  }
}

#endif
