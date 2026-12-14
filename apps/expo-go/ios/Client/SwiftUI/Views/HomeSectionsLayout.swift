// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

enum HomeSectionPlacement {
  case spanning
  case leading
  case trailing
}

extension View {
  func homeSection(_ placement: HomeSectionPlacement) -> some View {
    layoutValue(key: HomeSectionPlacementKey.self, value: placement)
  }
}

private struct HomeSectionPlacementKey: LayoutValueKey {
  static let defaultValue = HomeSectionPlacement.spanning
}

/// One layout arranges both the stacked and the two-column form, so a section keeps its state
/// (alert, sheet, loading flag) when a resize moves it between them.
struct HomeSectionsLayout: Layout {
  var spacing: CGFloat
  var dynamicTypeSize: DynamicTypeSize
  var allowsColumns: Bool

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let width = proposal.width, usesColumns(for: width, subviews: subviews) else {
      let stack = stack
      var stackCache = stack.makeCache(subviews: subviews)
      return stack.sizeThatFits(proposal: stackProposal(for: proposal), subviews: subviews, cache: &stackCache)
    }
    return columns(for: width, subviews: subviews).size
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    guard let width = proposal.width, usesColumns(for: width, subviews: subviews) else {
      let stack = stack
      var stackCache = stack.makeCache(subviews: subviews)
      stack.placeSubviews(in: bounds, proposal: stackProposal(for: proposal), subviews: subviews, cache: &stackCache)
      return
    }

    let slots = columns(for: width, subviews: subviews).slots
    for (subview, slot) in zip(subviews, slots) {
      subview.place(
        at: CGPoint(x: bounds.minX + slot.midX, y: bounds.minY + slot.minY),
        anchor: .top,
        proposal: ProposedViewSize(width: slot.width, height: nil)
      )
    }
  }

  // `VStackLayout` keeps its layout methods internal. `AnyLayout` exposes them.
  private var stack: AnyLayout {
    AnyLayout(VStackLayout(spacing: spacing))
  }

  private func stackProposal(for proposal: ProposedViewSize) -> ProposedViewSize {
    ProposedViewSize(width: proposal.width.map(ContentLayout.contentWidth(for:)), height: proposal.height)
  }

  private func usesColumns(for width: CGFloat, subviews: Subviews) -> Bool {
    allowsColumns
      && ContentLayout.columnCount(for: width, dynamicTypeSize: dynamicTypeSize) == 2
      && subviews.contains { $0[HomeSectionPlacementKey.self] == .trailing }
  }

  private struct Slot {
    var midX: CGFloat = 0
    var minY: CGFloat = 0
    var width: CGFloat = 0
  }

  private func columns(for width: CGFloat, subviews: Subviews) -> (size: CGSize, slots: [Slot]) {
    let columnWidth = ContentLayout.columnWidth(for: width, dynamicTypeSize: dynamicTypeSize)
    let fullWidth = 2 * columnWidth + ContentLayout.columnSpacing
    var slots = [Slot](repeating: Slot(), count: subviews.count)

    var spanningBottom: CGFloat = 0
    for (index, subview) in subviews.enumerated() where subview[HomeSectionPlacementKey.self] == .spanning {
      slots[index] = Slot(midX: fullWidth / 2, minY: spanningBottom, width: fullWidth)
      spanningBottom += height(of: subview, width: fullWidth) + spacing
    }

    var leadingBottom = spanningBottom
    var trailingBottom = spanningBottom
    for (index, subview) in subviews.enumerated() {
      switch subview[HomeSectionPlacementKey.self] {
      case .spanning:
        continue
      case .leading:
        slots[index] = Slot(midX: columnWidth / 2, minY: leadingBottom, width: columnWidth)
        leadingBottom += height(of: subview, width: columnWidth) + spacing
      case .trailing:
        slots[index] = Slot(midX: fullWidth - columnWidth / 2, minY: trailingBottom, width: columnWidth)
        trailingBottom += height(of: subview, width: columnWidth) + spacing
      }
    }

    let bottom = max(spanningBottom, leadingBottom, trailingBottom) - spacing
    return (CGSize(width: fullWidth, height: max(bottom, 0)), slots)
  }

  private func height(of subview: LayoutSubview, width: CGFloat) -> CGFloat {
    subview.sizeThatFits(ProposedViewSize(width: width, height: nil)).height
  }
}
