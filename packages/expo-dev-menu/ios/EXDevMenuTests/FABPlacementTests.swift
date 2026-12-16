#if !os(macOS) && !os(tvOS)
import Combine
#endif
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

    let afterBounds = FABPlacement.ranges(
      bounds: compactBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: 120)
    #expect(afterBounds.x + drawn.maxX == 490)

    let afterSafeArea = FABPlacement.ranges(
      bounds: compactBounds,
      safeArea: duoRail,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: afterBounds.y)
    #expect(afterSafeArea.x + drawn.maxX == 416)
    #expect(afterSafeArea.y == afterBounds.y)
  }

  @Test
  func `keeps a trailing button on the outer trailing edge when expanding from closed to open display`() {
    let drawn = centredPill(height: 44)
    let closedBounds = CGSize(width: 393, height: 852)
    let openBounds = CGSize(width: 780, height: 852)
    let duoRail = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 84)

    let atDuoRail = FABPlacement.ranges(
      bounds: closedBounds,
      safeArea: duoRail,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: 120)
    #expect(atDuoRail.x + drawn.maxX == 309)

    let afterExpand = FABPlacement.ranges(
      bounds: openBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: atDuoRail.y)
    #expect(afterExpand.x + drawn.maxX == 770)
    #expect(afterExpand.y == atDuoRail.y)
  }

  @Test
  func `keeps a trailing button on the trailing edge across portrait to landscape rotation`() {
    let drawn = centredPill(height: 44)
    let landscapeBounds = CGSize(width: 852, height: 393)
    let landscapeInsets = FABInsets(top: 0, leading: 59, bottom: 21, trailing: 59)

    let portraitPos = FABPlacement.ranges(
      bounds: bounds,
      safeArea: notch,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: 120)
    #expect(portraitPos.x + drawn.maxX == 383)

    let landscapePos = FABPlacement.ranges(
      bounds: landscapeBounds,
      safeArea: landscapeInsets,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: portraitPos.y)
    #expect(landscapePos.x + drawn.maxX == 793)
  }

  @Test
  func `keeps a right-edge button on the right in narrow bounds with an asymmetric 84pt rail`() {
    let drawn = centredPill(height: 44)
    let narrowBounds = CGSize(width: 200, height: 393)
    let duoRail = FABInsets(top: 0, leading: 0, bottom: 0, trailing: 84)
    let initialRanges = FABPlacement.ranges(
      bounds: narrowBounds,
      safeArea: duoRail,
      drawnFrame: drawn,
      inset: inset
    )
    let rightEdgePos = initialRanges.point(on: .trailing, y: 120)
    #expect(rightEdgePos.x == initialRanges.x.upperBound)

    let afterTopChange = FABPlacement.ranges(
      bounds: narrowBounds,
      safeArea: FABInsets(top: 20, leading: 0, bottom: 0, trailing: 84),
      drawnFrame: drawn,
      inset: inset
    ).point(on: .trailing, y: rightEdgePos.y)
    #expect(afterTopChange.x == initialRanges.x.upperBound)

    let clearedRanges = FABPlacement.ranges(
      bounds: narrowBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    )
    let afterClear = clearedRanges.point(on: .trailing, y: rightEdgePos.y)
    #expect(afterClear.x == clearedRanges.x.upperBound)
  }

  @Test
  func `re-snaps a left-edge button clear of an 84pt leading rail without crossing to the right`() {
    let drawn = centredPill(height: 44)
    let compactBounds = CGSize(width: 500, height: 393)
    let leadingRail = FABInsets(top: 0, leading: 84, bottom: 0, trailing: 0)

    let leftEdgePos = FABPlacement.ranges(
      bounds: compactBounds,
      safeArea: flat,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .leading, y: 120)
    #expect(leftEdgePos.x + drawn.minX == 10)

    let afterSafeArea = FABPlacement.ranges(
      bounds: compactBounds,
      safeArea: leadingRail,
      drawnFrame: drawn,
      inset: inset
    ).point(on: .leading, y: leftEdgePos.y)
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
    #expect(snapped.edge == .trailing)
    #expect(snapped.position.x == ranges.x.upperBound)
    #expect(snapped.position.y == 270)

    let snappedLeading = FABPlacement.snapToEdge(
      from: CGPoint(x: 150, y: 200),
      velocity: CGPoint(x: -100, y: 0),
      momentumFactor: 0.35,
      bounds: bounds,
      safeArea: notch,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(snappedLeading.edge == .leading)
    #expect(snappedLeading.position.x == ranges.x.lowerBound)

    let snappedClampedY = FABPlacement.snapToEdge(
      from: CGPoint(x: 150, y: 200),
      velocity: CGPoint(x: 100, y: 5000),
      momentumFactor: 0.35,
      bounds: bounds,
      safeArea: notch,
      drawnFrame: drawn,
      inset: inset
    )
    #expect(snappedClampedY.edge == .trailing)
    #expect(snappedClampedY.position.x == ranges.x.upperBound)
    #expect(snappedClampedY.position.y == ranges.y.upperBound)
  }

  #if !os(macOS) && !os(tvOS)
  @Test
  @MainActor
  func `publishes safe area updates only when insets change`() {
    let initial = FABInsets(top: 59, leading: 0, bottom: 34, trailing: 0)
    let state = FABSafeAreaState(insets: initial)
    var publishedCount = 0
    let cancellable = state.objectWillChange.sink { _ in
      publishedCount += 1
    }
    defer { cancellable.cancel() }

    state.update(initial)
    #expect(publishedCount == 0)
    #expect(state.insets == initial)

    let updated = FABInsets(top: 59, leading: 0, bottom: 34, trailing: 84)
    state.update(updated)
    #expect(publishedCount == 1)
    #expect(state.insets == updated)

    state.update(updated)
    #expect(publishedCount == 1)
  }
  #endif
}
