// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ExpoView<MenuProps>
public struct MenuView: View {
  // If label is a component, it is passed as a child, so we need to exclude it in order to display the menu content
  @ViewBuilder
  private func childrenWithoutLabel() -> some View {
    ForEach(children.withoutSlot("label")) { $0 }
  }

  public var body: some View {
    content
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
    if #available(iOS 14.0, tvOS 17.0, *) {
      let labelContent = children.slot("label")

      if props.hasPrimaryAction {
        // With primaryAction, tap triggers callback and long-press shows menu
        if let systemImage = props.systemImage, let label = props.label {
          Menu(LocalizedStringKey(label), systemImage: systemImage) { children } primaryAction: { props.onPrimaryAction() }
        } else if let labelContent {
          Menu { childrenWithoutLabel() } label: { labelContent } primaryAction: { props.onPrimaryAction() }
        } else if let label = props.label {
          Menu(LocalizedStringKey(label)) { children } primaryAction: { props.onPrimaryAction() }
        }
      } else {
        // Without primaryAction, tap shows menu
        if let systemImage = props.systemImage, let label = props.label {
          Menu(label, systemImage: systemImage) { children }
        } else if let labelContent {
          Menu { childrenWithoutLabel() } label: { labelContent }
        } else if let label = props.label {
          Menu(label) { children }
        }
      }
    }
  }
}
