// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

@ViewProps(extending: ExpoUIViewProps.self)
public struct FlowRowProps {
  var horizontalSpacing: CGFloat = 0
  var verticalSpacing: CGFloat = 0
}

@ExpoView<FlowRowProps>
public struct FlowRowView: View {
  public var body: some View {
    FlowRowLayout(horizontalSpacing: props.horizontalSpacing, verticalSpacing: props.verticalSpacing) {
      children
    }
    .environment(\.universalPercentageParent, false)
    .applyExpoUIViewProps(props.base, appContext: appContext)
  }
}

private struct FlowRowLayout: Layout {
  let horizontalSpacing: CGFloat
  let verticalSpacing: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    layout(subviews, width: proposal.width)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    _ = layout(subviews, width: bounds.width, origin: bounds.origin)
  }

  private func layout(_ subviews: Subviews, width: CGFloat?, origin: CGPoint? = nil) -> CGSize {
    let availableWidth = width ?? .infinity
    let proposal = ProposedViewSize(width: availableWidth.isFinite ? availableWidth : nil, height: nil)
    var size = CGSize.zero
    var rowWidth: CGFloat = 0
    var rowHeight: CGFloat = 0

    for (index, subview) in subviews.enumerated() {
      let item = subview.sizeThatFits(proposal)
      if index > 0 {
        if rowWidth + horizontalSpacing + item.width > availableWidth {
          size.height += rowHeight + verticalSpacing
          rowWidth = 0
          rowHeight = 0
        } else {
          rowWidth += horizontalSpacing
        }
      }
      if let origin {
        subview.place(at: CGPoint(x: origin.x + rowWidth, y: origin.y + size.height), proposal: proposal)
      }
      rowWidth += item.width
      rowHeight = max(rowHeight, item.height)
      size.width = max(size.width, rowWidth)
    }
    // An oversized child must not widen the row and change the line breaks during placement.
    size.width = min(size.width, availableWidth)
    size.height += rowHeight
    return size
  }
}
