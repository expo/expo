// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct DisclosureGroupViewProps {
  var label: String?
  var isExpanded: Bool = true
  var onIsExpandedChange: (DisclosureGroupIsExpandedChange) -> Void
}

@Record
struct DisclosureGroupIsExpandedChange {
  var isExpanded: Bool = false
}

@ExpoView<DisclosureGroupViewProps>
public struct DisclosureGroupView: View {
  @State private var isExpanded: Bool = false

  public var body: some View {
    content
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
#if os(tvOS)
    Text("DisclosureGroupView is not supported on tvOS")
#else
    disclosureGroup
      .onChange(of: isExpanded) { newValue in
        if newValue == props.isExpanded { return }
        props.onIsExpandedChange(DisclosureGroupIsExpandedChange(isExpanded: newValue))
      }
      .onChange(of: props.isExpanded) { newValue in
        isExpanded = newValue
      }
      .onAppear {
        isExpanded = props.isExpanded
      }
#endif
  }

#if !os(tvOS)
  @ViewBuilder
  private var disclosureGroup: some View {
    if let labelContent = children.slot("label") {
      DisclosureGroup(isExpanded: $isExpanded) {
        childrenWithoutLabel
      } label: {
        labelContent
      }
    } else {
      DisclosureGroup(props.label ?? "", isExpanded: $isExpanded) {
        children
      }
    }
  }

  @ViewBuilder
  private var childrenWithoutLabel: some View {
    ForEach(children.withoutSlot("label")) { $0 }
  }
#endif
}
