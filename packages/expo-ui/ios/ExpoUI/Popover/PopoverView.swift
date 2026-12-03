// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

@ExpoView<PopoverViewProps>
public struct PopoverView: View {
  @State private var isPresented: Bool = false

  public var body: some View {
    content
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
#if os(tvOS)
    triggerContent
#else
    triggerContent
      .popover(
        isPresented: $isPresented,
        attachmentAnchor: props.attachmentAnchor?.anchor ?? .rect(.bounds),
        arrowEdge: props.arrowEdge?.edge
      ) {
        if #available(iOS 16.4, *) {
          popoverContent
            .presentationCompactAdaptation(.popover)
        } else {
          popoverContent
        }
      }
      .onChange(
        of: isPresented,
        perform: { newValue in
          if props.isPresented != newValue {
            props.onIsPresentedChange(IsPresentedChangeEvent(isPresented: newValue))
          }
        }
      )
      .onChange(of: props.isPresented) { newValue in
        isPresented = newValue
      }
      .onAppear {
        isPresented = props.isPresented
      }
#endif
  }

  @ViewBuilder
  private var triggerContent: some View {
    if let content = children.slot("trigger") {
      content
    }
  }

  @ViewBuilder
  private var popoverContent: some View {
    if let content = children.slot("popover") {
      content
    }
  }
}
