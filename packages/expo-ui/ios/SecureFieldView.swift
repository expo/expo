// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct SecureFieldProps {
  var text: ObservableState?
  var maxLength: Int?
  var autoFocus: Bool = false
  var placeholder: String = ""
  var onTextChangeSync: WorkletCallback?
  var onTextChange: (TextChangeEvent) -> Void
  var onFocusChange: (FocusChangeEvent) -> Void
}

@ViewState
public final class SecureFieldState: ViewState<SecureFieldProps>, ExpoSwiftUI.FocusableView {
  let fallbackText = ObservableState(value: "")
  @Published var isFocused = false
  var lastTypedText: String?

  var effectiveText: ObservableState {
    props.text ?? fallbackText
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

@ExpoView<SecureFieldProps, SecureFieldState>
public struct SecureFieldView: View {
  @FocusState private var isFocused: Bool

  private var promptText: Text? {
    guard let slot = children.slot("placeholder") else { return nil }
    return slot.props.children?
      .compactMap { ($0.childView as? TextView)?.buildText() }
      .first
  }

  public var body: some View {
    StatefulSecureField(
      textState: state.effectiveText,
      props: props,
      viewState: state,
      isFocused: $isFocused,
      promptText: promptText
    )
    .applyExpoUIViewProps(props.base, appContext: appContext)
  }
}

private struct StatefulSecureField: View {
  @ObservedObject var textState: ObservableState
  let props: SecureFieldProps
  @ObservedObject var viewState: SecureFieldState
  @FocusState.Binding var isFocused: Bool
  let promptText: Text?

  // See `StatefulTextField.userMutatingState` in TextFieldView.swift.
  @State private var userMutatingState = false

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
        props.onTextChangeSync?.invoke(arguments: [text])
      }
    )
  }

  var body: some View {
    SecureField(
      promptText == nil ? props.placeholder : "",
      text: textBinding,
      prompt: promptText
    )
    .focused($isFocused)
    .onAppear {
      if props.autoFocus {
        isFocused = true
      }
    }
    .onChange(of: textState.value as? String) { newValue in
      guard userMutatingState else { return }
      let str = newValue ?? ""
      if let max = props.maxLength, str.utf16.count > max {
        textState.value = str.prefix(utf16Count: max)
        return
      }
      userMutatingState = false
      props.onTextChange(TextChangeEvent(value: str))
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
