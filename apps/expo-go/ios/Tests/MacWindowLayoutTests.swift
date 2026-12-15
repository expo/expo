// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest

@testable import Expo_Go

final class MacWindowLayoutTests: XCTestCase {
  private let sceneBounds = CGRect(x: 0, y: 0, width: 1400, height: 900)
  private let titleBarHeight: CGFloat = 67
  private let phone = CGSize(width: 402, height: 874)

  private func layout(showsNavigator: Bool = true, showsInspector: Bool = true, in sceneBounds: CGRect? = nil) -> MacWindowLayout {
    return MacWindowLayout(
      sceneBounds: sceneBounds ?? self.sceneBounds,
      titleBarHeight: titleBarHeight,
      showsNavigator: showsNavigator,
      showsInspector: showsInspector
    )
  }

  func testSidePanesTakeTheFullHeightAtBothEdges() {
    let layout = layout()

    XCTAssertEqual(layout.navigatorFrame, CGRect(x: 0, y: 0, width: 312, height: 900))
    XCTAssertEqual(layout.inspectorFrame, CGRect(x: 1010, y: 0, width: 390, height: 900))
    XCTAssertEqual(layout.centerColumn, CGRect(x: 312, y: 0, width: 698, height: 900))
    XCTAssertEqual(layout.sidePanesWidth, 702)
  }

  func testToolbarIsTheCenterColumnUnderTheTitleBar() {
    XCTAssertEqual(layout().toolbarFrame, CGRect(x: 312, y: 0, width: 698, height: 67))
  }

  func testClosedSidePanesGiveTheirWidthToTheCenterColumn() {
    let layout = layout(showsNavigator: false, showsInspector: false)

    XCTAssertNil(layout.navigatorFrame)
    XCTAssertNil(layout.inspectorFrame)
    XCTAssertEqual(layout.centerColumn, sceneBounds)
    XCTAssertEqual(layout.sidePanesWidth, 0)
  }

  func testOnlyTheOpenSidePaneTakesWidth() {
    let layout = layout(showsNavigator: false)

    XCTAssertNil(layout.navigatorFrame)
    XCTAssertEqual(layout.inspectorFrame, CGRect(x: 1010, y: 0, width: 390, height: 900))
    XCTAssertEqual(layout.centerColumn, CGRect(x: 0, y: 0, width: 1010, height: 900))
  }

  func testSceneNarrowerThanTheSidePanesHasAnEmptyCenterColumn() {
    let layout = layout(in: CGRect(x: 0, y: 0, width: 600, height: 900))

    XCTAssertEqual(layout.centerColumn.width, 0)
    XCTAssertEqual(layout.centerColumn.minX, 312)
  }

  func testPreviewIsBetweenTheToolbarAndTheDrawer() {
    XCTAssertEqual(layout().previewFrame(drawerHeight: 44), CGRect(x: 312, y: 67, width: 698, height: 789))
    XCTAssertEqual(layout().previewFrame(drawerHeight: 0), CGRect(x: 312, y: 67, width: 698, height: 833))
  }

  func testPreviewOfASceneThatIsTooShortHasNoHeight() {
    let layout = layout(in: CGRect(x: 0, y: 0, width: 1400, height: 100))

    XCTAssertEqual(layout.previewFrame(drawerHeight: 44).height, 0)
  }

  func testMinimumSceneSizeHoldsTheOpenSidePanesThePreviewAndTheDrawer() {
    let previewSize = MacWindowLayout.minimumPreviewSize

    XCTAssertEqual(
      layout().minimumSceneSize(previewSize: previewSize, drawerHeight: 44),
      CGSize(width: 312 + 320 + 390, height: 67 + 320 + 44)
    )
    XCTAssertEqual(
      layout(showsNavigator: false, showsInspector: false).minimumSceneSize(previewSize: phone),
      CGSize(width: 402, height: 67 + 874)
    )
  }

  func testFitScaleNeverExceedsActualSize() {
    let preview = CGRect(x: 0, y: 0, width: 2000, height: 2000)

    XCTAssertEqual(MacWindowLayout.fitScale(of: phone, in: preview), 1)
  }

  func testFitScaleKeepsTheMarginOnEachSide() {
    let margin = MacWindowLayout.previewMargin
    let exactFit = CGRect(x: 0, y: 0, width: phone.width + 2 * margin, height: phone.height + 2 * margin)

    XCTAssertEqual(MacWindowLayout.fitScale(of: phone, in: exactFit), 1)
    XCTAssertLessThan(MacWindowLayout.fitScale(of: phone, in: exactFit.insetBy(dx: 0, dy: 1)), 1)
    XCTAssertLessThan(MacWindowLayout.fitScale(of: phone, in: exactFit.insetBy(dx: 1, dy: 0)), 1)
  }

  func testFitScaleFollowsTheAxisWithLessRoom() {
    let margin = MacWindowLayout.previewMargin
    let halfHeight = CGRect(x: 0, y: 0, width: 2000, height: phone.height / 2 + 2 * margin)
    let quarterWidth = CGRect(x: 0, y: 0, width: phone.width / 4 + 2 * margin, height: phone.height / 2 + 2 * margin)

    XCTAssertEqual(MacWindowLayout.fitScale(of: phone, in: halfHeight), 0.5, accuracy: 0.0001)
    XCTAssertEqual(MacWindowLayout.fitScale(of: phone, in: quarterWidth), 0.25, accuracy: 0.0001)
  }

  func testFitScaleOfAPreviewWithoutRoomStaysAboveZero() {
    let preview = CGRect(x: 0, y: 0, width: 10, height: 10)

    XCTAssertEqual(MacWindowLayout.fitScale(of: phone, in: preview), MacWindowLayout.minimumFitScale)
  }

  func testFitFrameIsCenteredInThePreviewOnWholePoints() {
    let preview = CGRect(x: 312, y: 67, width: 699, height: 600)

    XCTAssertEqual(
      MacWindowLayout.fitFrame(of: phone, in: preview),
      CGRect(x: 312 + 148, y: 67 - 137, width: 402, height: 874)
    )
  }

  func testFitFrameScaledAboutItsCenterStaysInsideThePreview() {
    let preview = CGRect(x: 312, y: 67, width: 699, height: 600)
    let frame = MacWindowLayout.fitFrame(of: phone, in: preview)
    let scale = MacWindowLayout.fitScale(of: phone, in: preview)
    let scaledFrame = frame.insetBy(dx: frame.width * (1 - scale) / 2, dy: frame.height * (1 - scale) / 2)

    XCTAssertTrue(preview.contains(scaledFrame))
    XCTAssertEqual(scaledFrame.minY - preview.minY, MacWindowLayout.previewMargin, accuracy: 1)
    XCTAssertEqual(preview.maxY - scaledFrame.maxY, MacWindowLayout.previewMargin, accuracy: 1)
  }

  // MARK: - Device Only

  func testResizedWindowKeepsItsTopEdgeAndItsHorizontalCenter() {
    let display = CGRect(x: 0, y: 25, width: 1512, height: 920)
    let frame = CGRect(x: 100, y: 100, width: 874, height: 700)

    XCTAssertEqual(
      frame.resized(to: CGSize(width: 310, height: 705), inside: display),
      CGRect(x: 382, y: 100, width: 310, height: 705)
    )
  }

  func testResizedWindowMovesOnlyAsFarAsItMustToStayOnTheDisplay() {
    let display = CGRect(x: 0, y: 25, width: 1512, height: 920)
    let frame = CGRect(x: 1300, y: 400, width: 200, height: 300)

    XCTAssertEqual(
      frame.resized(to: CGSize(width: 310, height: 705), inside: display),
      CGRect(x: 1202, y: 240, width: 310, height: 705)
    )
  }

  func testResizedWindowLargerThanTheDisplayStartsAtTheOriginOfTheDisplay() {
    let display = CGRect(x: 0, y: 25, width: 300, height: 600)
    let frame = CGRect(x: 50, y: 100, width: 200, height: 300)

    XCTAssertEqual(
      frame.resized(to: CGSize(width: 310, height: 705), inside: display),
      CGRect(x: 0, y: 25, width: 310, height: 705)
    )
  }

  func testZoomTitleShowsTheScaleAsWholePercent() {
    XCTAssertEqual(MacWindowLayout.zoomTitle(scale: 1, isFit: false), "100%")
    XCTAssertEqual(MacWindowLayout.zoomTitle(scale: 0.8964, isFit: true), "Fit · 90%")
    XCTAssertEqual(MacWindowLayout.zoomTitle(scale: 1, isFit: true), "Fit · 100%")
  }

  func testProjectBehindHomeKeepsTheSizeOfItsDevice() {
    let preview = CGSize(width: 844, height: 1230)

    XCTAssertEqual(MacWindowLayout.projectSize(windowSize: preview, isProjectInFront: false, lastProjectSize: phone), phone)
  }

  func testProjectInFrontHasTheSizeOfItsWindow() {
    let largePhone = CGSize(width: 440, height: 956)

    XCTAssertEqual(MacWindowLayout.projectSize(windowSize: phone, isProjectInFront: true, lastProjectSize: phone), phone)
    XCTAssertEqual(MacWindowLayout.projectSize(windowSize: largePhone, isProjectInFront: true, lastProjectSize: phone), largePhone)
  }

  func testDrawerCanTakeTheSceneDownToTheLeastPreviewWithZoomToFit() {
    let height = MacWindowLayout.maximumDrawerHeight(
      sceneHeight: 1000,
      titleBarHeight: titleBarHeight,
      actualSizeDeviceHeight: nil,
      tallestSceneHeight: 1700
    )

    XCTAssertEqual(height, 1000 - 67 - 320)
  }

  func testDrawerCanGrowWithTheWindowWithActualSize() {
    // The scene holds the title bar, the phone and a drawer of 300 pt, as after the drawer expands.
    let sceneHeight = titleBarHeight + phone.height + 300

    let height = MacWindowLayout.maximumDrawerHeight(
      sceneHeight: sceneHeight,
      titleBarHeight: titleBarHeight,
      actualSizeDeviceHeight: phone.height,
      tallestSceneHeight: 1700
    )

    XCTAssertEqual(height, 1700 - 67 - 874)
    XCTAssertGreaterThan(height, 300)
  }

  func testDrawerKeepsItsRoomWithActualSizeWhenTheDisplayHasNoRoomBelowTheWindow() {
    let sceneHeight = titleBarHeight + phone.height + 300

    for tallestSceneHeight in [sceneHeight, sceneHeight - 100] {
      let height = MacWindowLayout.maximumDrawerHeight(
        sceneHeight: sceneHeight,
        titleBarHeight: titleBarHeight,
        actualSizeDeviceHeight: phone.height,
        tallestSceneHeight: tallestSceneHeight
      )

      XCTAssertEqual(height, 300)
    }
  }
}
