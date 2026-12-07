// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct BottomSheetProps {
  var isPresented: Bool = false
  var fitToContents: Bool = false
  var onIsPresentedChange: (IsPresentedChangeEvent) -> Void
  var onDismiss: () -> Void
}

struct SizePreferenceKey: PreferenceKey {
  static var defaultValue: CGSize?

  static func reduce(value: inout CGSize?, nextValue: () -> CGSize?) {
    guard let nextValue = nextValue() else {
      return
    }
    value = nextValue
  }
}

private struct ReadSizeModifier: ViewModifier {
  private var sizeView: some View {
    GeometryReader { geometry in
      Color.clear
        .preference(key: SizePreferenceKey.self, value: geometry.size)
        .allowsHitTesting(false)
    }
  }

  func body(content: Content) -> some View {
    content.background(sizeView)
  }
}

private struct BottomSheetSizeReader<Content: View>: View {
  let content: Content
  let onSizeChange: ((CGSize) -> Void)?

  init(
    content: Content,
    onSizeChange: ((CGSize) -> Void)? = nil
  ) {
    self.content = content
    self.onSizeChange = onSizeChange
  }

  var body: some View {
    content
      .modifier(ReadSizeModifier())
      .onPreferenceChange(SizePreferenceKey.self) { size in
        if let size, let onSizeChange {
          onSizeChange(size)
        }
      }
  }
}

@ExpoView<BottomSheetProps>
public struct BottomSheetView: View {
  @State private var isPresented: Bool = false
  @State private var childrenSize: CGSize = .zero

  private func handleSizeChange(_ size: CGSize) {
    guard childrenSize != size else { return }
    childrenSize = size
  }

  @ViewBuilder
  private func contentChildren() -> some View {
    ForEach(children.withoutSlots()) { $0 }
  }

  @ViewBuilder
  private var sheetContent: some View {
    if props.fitToContents {
      let content = BottomSheetSizeReader(
        content: contentChildren(),
        onSizeChange: handleSizeChange
      )
      if #available(iOS 16.0, tvOS 16.0, *) {
        content.presentationDetents(childrenSize.height > 0 ? [.height(childrenSize.height)] : [.medium])
      } else {
        content
      }
    } else {
      contentChildren()
    }
  }

  @ViewBuilder
  private var presentedContent: some View {
    if let background = children.slot("presentationBackground") {
      sheetContent.presentationBackground { background }
    } else {
      sheetContent
    }
  }

  @ViewBuilder
  private var anchor: some View {
    if let anchorView = children.slot("anchor") {
      anchorView
    } else {
      Color.clear.frame(width: 0, height: 0)
    }
  }

  public var body: some View {
    anchor
      .sheet(isPresented: $isPresented, onDismiss: {
        props.onDismiss()
      }) {
        presentedContent
      }
      .onChange(of: isPresented, perform: { newIsPresented in
        if props.isPresented == newIsPresented {
          return
        }
        props.onIsPresentedChange(IsPresentedChangeEvent(isPresented: newIsPresented))
      })
      .onChange(of: props.isPresented) { newValue in
        isPresented = newValue
      }
      .onAppear {
        isPresented = props.isPresented
      }
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }
}
