// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

internal enum SwipeActionsEdge: String, Enumerable {
  case leading
  case trailing

  func toNativeEdge() -> HorizontalEdge {
    switch self {
    case .leading:
      return .leading
    case .trailing:
      return .trailing
    }
  }
}

private struct SwipeActionsSlot {
  let edge: SwipeActionsEdge
  let allowsFullSwipe: Bool
  let view: SlotView
}

@ExpoView<ExpoUIViewProps>
public struct SwipeActionsView: View {
  public var body: some View {
    content
      .applyExpoUIViewProps(props, appContext: appContext)
  }

  @ViewBuilder
  private var content: some View {
    let child = children.withoutSlots().first
#if os(tvOS)
    if let child {
      child
    }
#else
    if let child {
      contentWithSwipeActions(child)
    }
#endif
  }

#if !os(tvOS)
  @ViewBuilder
  private func contentWithSwipeActions<Content: View>(_ content: Content) -> some View {
    let leading = actionSlot(for: .leading)
    let trailing = actionSlot(for: .trailing)

    if let leading, let trailing {
      content
        .swipeActions(edge: .leading, allowsFullSwipe: leading.allowsFullSwipe) {
          leading.view
        }
        .swipeActions(edge: .trailing, allowsFullSwipe: trailing.allowsFullSwipe) {
          trailing.view
        }
    } else if let leading {
      content
        .swipeActions(edge: .leading, allowsFullSwipe: leading.allowsFullSwipe) {
          leading.view
        }
    } else if let trailing {
      content
        .swipeActions(edge: .trailing, allowsFullSwipe: trailing.allowsFullSwipe) {
          trailing.view
        }
    } else {
      content
    }
  }
#endif

  private func actionSlot(for edge: SwipeActionsEdge) -> SwipeActionsSlot? {
    children
      .slots("actions")
      .compactMap(parseActionSlot)
      .first { $0.edge == edge }
  }

  private func parseActionSlot(_ slot: SlotView) -> SwipeActionsSlot? {
    guard let edgeName = slot.extra("edge", as: String.self),
          let edge = SwipeActionsEdge(rawValue: edgeName) else {
      return nil
    }

    return SwipeActionsSlot(
      edge: edge,
      allowsFullSwipe: slot.extra("allowsFullSwipe", as: Bool.self) ?? true,
      view: slot
    )
  }
}
