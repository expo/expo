// Copyright 2015-present 650 Industries. All rights reserved.

import CoreGraphics

struct FABInsets: Equatable {
  static let zero = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 0)

  let top: CGFloat
  let leading: CGFloat
  let bottom: CGFloat
  let trailing: CGFloat
}

enum FABEdge: String, Equatable {
  case leading
  case trailing
}

struct FABPlacementRanges: Equatable {
  let x: ClosedRange<CGFloat>
  let y: ClosedRange<CGFloat>

  func clamp(_ point: CGPoint) -> CGPoint {
    return CGPoint(
      x: min(max(point.x, x.lowerBound), x.upperBound),
      y: min(max(point.y, y.lowerBound), y.upperBound)
    )
  }

  func nearestEdge(for xPosition: CGFloat) -> FABEdge {
    let midpointX = (x.lowerBound + x.upperBound) / 2
    return xPosition < midpointX ? .leading : .trailing
  }

  func point(on edge: FABEdge, y yPosition: CGFloat) -> CGPoint {
    let targetX = edge == .leading ? x.lowerBound : x.upperBound
    let targetY = min(max(yPosition, y.lowerBound), y.upperBound)
    return CGPoint(x: targetX, y: targetY)
  }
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

  static func clamp(
    _ point: CGPoint,
    bounds: CGSize,
    safeArea: FABInsets,
    drawnFrame: CGRect,
    inset: CGFloat
  ) -> CGPoint {
    let validRanges = ranges(
      bounds: bounds,
      safeArea: safeArea,
      drawnFrame: drawnFrame,
      inset: inset
    )
    return validRanges.clamp(point)
  }

  static func snapToEdge(
    from point: CGPoint,
    velocity: CGPoint = .zero,
    momentumFactor: CGFloat = 0,
    bounds: CGSize,
    safeArea: FABInsets,
    drawnFrame: CGRect,
    inset: CGFloat
  ) -> (position: CGPoint, edge: FABEdge) {
    let validRanges = ranges(
      bounds: bounds,
      safeArea: safeArea,
      drawnFrame: drawnFrame,
      inset: inset
    )
    let projectedX = point.x + velocity.x * momentumFactor
    let edge = validRanges.nearestEdge(for: projectedX)
    let target = validRanges.point(on: edge, y: point.y + velocity.y * momentumFactor)

    return (target, edge)
  }

  /// Expands the FAB frame by touch slop while clipping to the window's safe area so
  /// transparent padding and touch slop never intercept taps inside system bars or rails.
  static func hitArea(
    for fabFrame: CGRect,
    in bounds: CGRect,
    safeArea: FABInsets,
    slop: CGFloat = 10
  ) -> CGRect {
    guard !fabFrame.isEmpty else {
      return .null
    }
    let safeBounds = CGRect(
      x: bounds.minX + safeArea.leading,
      y: bounds.minY + safeArea.top,
      width: max(0, bounds.width - safeArea.leading - safeArea.trailing),
      height: max(0, bounds.height - safeArea.top - safeArea.bottom)
    )
    return fabFrame.insetBy(dx: -slop, dy: -slop).intersection(safeBounds)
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
