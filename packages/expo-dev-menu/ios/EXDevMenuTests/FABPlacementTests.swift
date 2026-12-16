import CoreGraphics
import Testing

@testable import EXDevMenu

@Suite("FAB placement ranges")
struct FABPlacementTests {
  private let bounds = CGSize(width: 393, height: 852)
  private let inset: CGFloat = 10
  private let ring = FABPlacement.ringOverhang

  private let notch = FABInsets(top: 59, leading: 0, bottom: 34, trailing: 0)
  private let flat = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 0)

  private func centredPill(height: CGFloat) -> CGRect {
    let width = 44 + ring * 2
    return CGRect(
      x: (72 - width) / 2,
      y: (94 - height) / 2 - ring,
      width: width,
      height: height + ring * 2
    )
  }

  private func topAlignedPill(height: CGFloat) -> CGRect {
    let width = 44 + ring * 2
    return CGRect(x: (80 - width) / 2, y: -ring, width: width, height: height + ring * 2)
  }

  @Test
  func `rests the painted pill on the safe area, not its layout box`() {
    let drawn = centredPill(height: 44)
    let ranges = FABPlacement.ranges(bounds: bounds, safeArea: notch, drawnFrame: drawn, inset: inset)

    #expect(ranges.y.lowerBound + drawn.minY == 59)
    #expect(ranges.y.upperBound + drawn.maxY == 818)
    #expect(ranges.x.lowerBound + drawn.minX == 10)
    #expect(ranges.x.upperBound + drawn.maxX == 383)
  }

  @Test
  func `keeps the top clear while the label is still showing`() {
    let drawn = centredPill(height: 72)
    let ranges = FABPlacement.ranges(bounds: bounds, safeArea: notch, drawnFrame: drawn, inset: inset)

    #expect(ranges.y.lowerBound + drawn.minY == 59)
    #expect(ranges.y.upperBound + drawn.maxY == 818)
  }

  @Test
  func `reserves room for a pill that hangs below the gear`() {
    let drawn = topAlignedPill(height: 75)
    let ranges = FABPlacement.ranges(bounds: bounds, safeArea: notch, drawnFrame: drawn, inset: inset)

    #expect(ranges.y.upperBound + drawn.maxY == 818)
  }

  @Test
  func `falls back to the inset when an edge has no safe area`() {
    let drawn = topAlignedPill(height: 75)
    let ranges = FABPlacement.ranges(bounds: bounds, safeArea: flat, drawnFrame: drawn, inset: inset)

    #expect(ranges.y.lowerBound + drawn.minY == 10)
    #expect(ranges.y.upperBound + drawn.maxY == 842)
  }

  @Test
  func `clears a side bar that is wider than the inset`() {
    let sideBar = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 59)
    let drawn = centredPill(height: 44)
    let ranges = FABPlacement.ranges(
      bounds: CGSize(width: 500, height: 500),
      safeArea: sideBar,
      drawnFrame: drawn,
      inset: inset
    )

    #expect(ranges.x.upperBound + drawn.maxX == 441)
    #expect(ranges.x.lowerBound + drawn.minX == 10)
  }

  @Test
  func `re-snaps clear of an 84pt trailing rail when safe area updates after a bounds change`() {
    let drawn = centredPill(height: 44)
    let compactBounds = CGSize(width: 500, height: 393)
    let duoRail = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 84)

    let afterBounds = FABPlacement.snapToEdge(
      from: CGPoint(x: 700, y: 120),
      bounds: compactBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(afterBounds.x + drawn.maxX == 490)

    let afterSafeArea = FABPlacement.snapToEdge(
      from: afterBounds,
      bounds: compactBounds,
      safeArea: duoRail,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(afterSafeArea.x + drawn.maxX == 416)
    #expect(afterSafeArea.y == afterBounds.y)
  }

  @Test
  func `re-snaps back to the trailing edge when an 84pt trailing rail clears`() {
    let drawn = centredPill(height: 44)
    let compactBounds = CGSize(width: 500, height: 393)
    let duoRail = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 84)

    let atDuoRail = FABPlacement.snapToEdge(
      from: CGPoint(x: 428, y: 120),
      bounds: compactBounds,
      safeArea: duoRail,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(atDuoRail.x + drawn.maxX == 416)

    let afterRailClears = FABPlacement.snapToEdge(
      from: atDuoRail,
      bounds: compactBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(afterRailClears.x + drawn.maxX == 490)
  }

  @Test
  func `keeps a right-edge button on the right in narrow bounds with an asymmetric 84pt rail`() {
    let drawn = centredPill(height: 44)
    let narrowBounds = CGSize(width: 220, height: 393)
    let duoRail = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 84)
    let initialRanges = FABPlacement.ranges(
      bounds: narrowBounds,
      safeArea: duoRail,
      drawnFrame: drawn,
      inset: inset
    )
    let rightEdgePos = CGPoint(x: initialRanges.x.upperBound, y: 120)
    #expect(rightEdgePos.x == 74)

    let afterTopChange = FABPlacement.snapToEdge(
      from: rightEdgePos,
      bounds: narrowBounds,
      safeArea: FABInsets(top: 20, leading: 0, bottom: 0, trailing: 84),
      drawnFrame: drawn,
      inset: inset
    )
    #expect(afterTopChange.x == initialRanges.x.upperBound)

    let afterClear = FABPlacement.snapToEdge(
      from: rightEdgePos,
      bounds: narrowBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    )
    let clearedRanges = FABPlacement.ranges(
      bounds: narrowBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(afterClear.x == clearedRanges.x.upperBound)
  }

  @Test
  func `re-snaps a left-edge button clear of an 84pt leading rail without crossing to the right`() {
    let drawn = centredPill(height: 44)
    let compactBounds = CGSize(width: 500, height: 393)
    let leadingRail = FABInsets(top: 0, leading: 84, bottom: 0, trailing: 0)

    let leftEdgePos = FABPlacement.snapToEdge(
      from: CGPoint(x: 0, y: 120),
      bounds: compactBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(leftEdgePos.x + drawn.minX == 10)

    let afterSafeArea = FABPlacement.snapToEdge(
      from: leftEdgePos,
      bounds: compactBounds,
      safeArea: leadingRail,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(afterSafeArea.x + drawn.minX == 84)
  }

  @Test
  func `clamps a position into updated trailing and vertical safe areas`() {
    let drawn = centredPill(height: 44)
    let updatedSafeArea = FABInsets(top: 59, leading: 0, bottom: 34, trailing: 84)

    let clampedTop = FABPlacement.clamp(
      CGPoint(x: 321, y: -11),
      bounds: bounds,
      safeArea: updatedSafeArea,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(clampedTop.x + drawn.maxX == bounds.width - 84)
    #expect(clampedTop.y + drawn.minY == 59)

    let clampedBottom = FABPlacement.clamp(
      CGPoint(x: 321, y: 769),
      bounds: bounds,
      safeArea: updatedSafeArea,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(clampedBottom.x + drawn.maxX == bounds.width - 84)
    #expect(clampedBottom.y + drawn.maxY == bounds.height - 34)
  }

  @Test
  func `applies horizontal and vertical drag momentum when snapping to an edge`() {
    let drawn = centredPill(height: 44)
    let ranges = FABPlacement.ranges(
      bounds: bounds,
      safeArea: notch,
      drawnFrame: drawn,
      inset: inset
    )

    let snapped = FABPlacement.snapToEdge(
      from: CGPoint(x: 150, y: 200),
      velocity: CGPoint(x: 100, y: 200),
      momentumFactor: 0.35,
      bounds: bounds,
      safeArea: notch,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(snapped.x == ranges.x.upperBound)
    #expect(snapped.y == 270)

    let snappedClampedY = FABPlacement.snapToEdge(
      from: CGPoint(x: 150, y: 200),
      velocity: CGPoint(x: 100, y: 5000),
      momentumFactor: 0.35,
      bounds: bounds,
      safeArea: notch,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(snappedClampedY.x == ranges.x.upperBound)
    #expect(snappedClampedY.y == ranges.y.upperBound)
  }
}
