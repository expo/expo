// Copyright 2015-present 650 Industries. All rights reserved.

import CoreGraphics

struct FABInsets {
  let top: CGFloat
  let leading: CGFloat
  let bottom: CGFloat
  let trailing: CGFloat
}

struct FABPlacementRanges {
  let x: ClosedRange<CGFloat>
  let y: ClosedRange<CGFloat>
}

enum FABPlacement {
  /// The ring is stroked on a path 4pt wider than the icon, so it paints this far outside it.
  static let ringOverhang: CGFloat = 4

  /// Origins the FAB frame may take, given the painted pill in that frame's coordinate space.
  static func ranges(
    bounds: CGSize,
    safeArea: FABInsets,
    drawnFrame: CGRect,
    inset: CGFloat
  ) -> FABPlacementRanges {
    // Keep `inset` from each edge, but never sit further in than the safe area already requires.
    let minX = max(safeArea.leading, inset) - drawnFrame.minX
    let maxX = bounds.width - max(safeArea.trailing, inset) - drawnFrame.maxX
    let minY = max(safeArea.top, inset) - drawnFrame.minY
    let maxY = bounds.height - max(safeArea.bottom, inset) - drawnFrame.maxY

    return FABPlacementRanges(
      x: min(minX, maxX)...max(minX, maxX),
      y: min(minY, maxY)...max(minY, maxY)
    )
  }

  /// Normalizes a position into `(0...1, 0...1)` relative to `ranges` so it survives rotation and width changes.
  static func normalizedPosition(for position: CGPoint, in ranges: FABPlacementRanges) -> CGPoint {
    let spanX = ranges.x.upperBound - ranges.x.lowerBound
    let spanY = ranges.y.upperBound - ranges.y.lowerBound
    let normX: CGFloat = spanX > 0 ? min(max((position.x - ranges.x.lowerBound) / spanX, 0), 1) : 1
    let normY: CGFloat = spanY > 0 ? min(max((position.y - ranges.y.lowerBound) / spanY, 0), 1) : 0
    return CGPoint(x: normX, y: normY)
  }

  /// Maps normalized `(0...1, 0...1)` ratios back into concrete origins for `ranges`, snapping X to the nearer edge.
  static func position(forNormalized normalized: CGPoint, in ranges: FABPlacementRanges) -> CGPoint {
    let clampedX = min(max(normalized.x, 0), 1)
    let clampedY = min(max(normalized.y, 0), 1)
    let x = clampedX < 0.5 ? ranges.x.lowerBound : ranges.x.upperBound
    let y = ranges.y.lowerBound + clampedY * (ranges.y.upperBound - ranges.y.lowerBound)
    return CGPoint(x: x, y: y)
  }
}
