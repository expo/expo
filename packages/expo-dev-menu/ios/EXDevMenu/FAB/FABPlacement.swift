// Copyright 2015-present 650 Industries. All rights reserved.

import CoreGraphics

struct FABInsets: Equatable {
  static let zero = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 0)

  let top: CGFloat
  let leading: CGFloat
  let bottom: CGFloat
  let trailing: CGFloat
}

enum FABEdge: Equatable {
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
}
