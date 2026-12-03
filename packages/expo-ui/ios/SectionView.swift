// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct SectionProps {
  var title: String?
  var isExpanded: Bool?
  var onIsExpandedChange: (SectionIsExpandedChange) -> Void
}

@Record
struct SectionIsExpandedChange {
  var isExpanded: Bool = false
}

@ExpoView<SectionProps>
public struct SectionView: View {
  @State private var isExpanded: Bool = true

  public var body: some View {
    sectionContent
      .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  @ViewBuilder
  private var sectionContent: some View {
    if #available(iOS 17.0, macOS 14.0, tvOS 17.0, *), let propIsExpanded = props.isExpanded {
      collapsibleSection
        .onAppear {
          isExpanded = props.isExpanded ?? true
        }
        .onChange(of: props.isExpanded) { newValue in
          if let newValue {
            isExpanded = newValue
          }
        }
        .onChange(of: isExpanded) { newValue in
          if propIsExpanded != newValue {
            props.onIsExpandedChange(SectionIsExpandedChange(isExpanded: newValue))
          }
        }
    } else {
      regularSection
    }
  }

  @ViewBuilder
  private var regularSection: some View {
    if let title = props.title, !title.isEmpty {
      if let footerView {
        Section {
          contentChildren
        } header: {
          Text(title)
        } footer: {
          footerView
        }
      } else {
        Section(title) {
          contentChildren
        }
      }
    } else if let headerView, let footerView {
      Section {
        contentChildren
      } header: {
        headerView
      } footer: {
        footerView
      }
    } else if let headerView {
      Section {
        contentChildren
      } header: {
        headerView
      }
    } else if let footerView {
      Section {
        contentChildren
      } footer: {
        footerView
      }
    } else {
      Section {
        contentChildren
      }
    }
  }

  @available(iOS 17.0, macOS 14.0, tvOS 17.0, *)
  @ViewBuilder
  private var collapsibleSection: some View {
    if let title = props.title, !title.isEmpty {
      Section(title, isExpanded: $isExpanded) {
        contentChildren
      }
    } else {
      Section(isExpanded: $isExpanded) {
        contentChildren
      } header: {
        headerView
      }
    }
  }
  
  private var contentChildren: SlotView? {
    children.slot("content")
  }

  private var headerView: SlotView? {
    children.slot("header")
  }

  private var footerView: SlotView? {
    children.slot("footer")
  }
}
