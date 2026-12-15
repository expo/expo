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

  func testWindowGrowsOnlyForADrawerThatItsSceneHasNoRoomFor() {
    let sceneHeight = titleBarHeight + phone.height + 300
    let layout = layout(in: CGRect(x: 0, y: 0, width: 1400, height: sceneHeight))

    XCTAssertEqual(layout.sceneHeightToGrowTo(previewHeight: phone.height, drawerHeight: 380), sceneHeight + 80)
    XCTAssertNil(layout.sceneHeightToGrowTo(previewHeight: phone.height, drawerHeight: 300))
    XCTAssertNil(layout.sceneHeightToGrowTo(previewHeight: phone.height, drawerHeight: 160))
  }

  func testWindowAtTheBottomOfTheDisplayDoesNotGrowForTheTallestDrawer() {
    // A Mac window of 1160 points ends at the bottom of the display. UIKit rounds its scene up, to
    // 1507 pt. The tallest scene is rounded down, to 1506 pt. The Mac window for a scene of 1507 pt
    // is rounded up again, to 1161 points, which the display has no room for.
    let sceneHeight: CGFloat = 1507
    let previewHeight: CGFloat = 984
    let layout = layout(in: CGRect(x: 0, y: 0, width: 1689, height: sceneHeight))

    let drawerHeight = MacWindowLayout.maximumDrawerHeight(
      sceneHeight: sceneHeight,
      titleBarHeight: titleBarHeight,
      actualSizeDeviceHeight: previewHeight,
      tallestSceneHeight: 1506
    )

    XCTAssertEqual(drawerHeight, 456)
    XCTAssertNil(layout.sceneHeightToGrowTo(previewHeight: previewHeight, drawerHeight: drawerHeight))
  }

  // MARK: - Device frame

  private func bezel(of deviceSize: CGSize, scale: CGFloat, in area: CGRect) -> CGRect {
    let deviceFrame = MacWindowLayout.deviceFrame(of: deviceSize, scale: scale, in: area)
    return MacWindowLayout.bezelFrame(around: deviceFrame, scale: scale)
  }

  func testFramedDeviceHasTheFrameOnEachSide() {
    let frameWidth = MacWindowLayout.deviceFrameWidth

    XCTAssertEqual(
      MacWindowLayout.framedSize(of: phone),
      CGSize(width: 402 + 2 * frameWidth, height: 874 + 2 * frameWidth)
    )
  }

  func testRoomOfADeviceIsItsFramedSizeAtTheScaleAndTheMargin() {
    let framedSize = MacWindowLayout.framedSize(of: phone)
    let margin = MacWindowLayout.deviceMargin

    XCTAssertEqual(
      MacWindowLayout.room(ofDevice: phone, scale: 1),
      CGSize(width: framedSize.width + 2 * margin, height: framedSize.height + 2 * margin)
    )
    XCTAssertEqual(
      MacWindowLayout.room(ofDevice: phone, scale: 0.5),
      CGSize(width: framedSize.width / 2 + 2 * margin, height: framedSize.height / 2 + 2 * margin)
    )
  }

  func testRoomOfADeviceIsInWholePoints() {
    let room = MacWindowLayout.room(ofDevice: phone, scale: 0.33)

    XCTAssertEqual(room.width, room.width.rounded())
    XCTAssertEqual(room.height, room.height.rounded())
    XCTAssertGreaterThanOrEqual(room.width, MacWindowLayout.framedSize(of: phone).width * 0.33 + 2 * MacWindowLayout.deviceMargin)
  }

  func testDeviceKeepsItsSizeAndIsCentredInItsAreaOnWholePoints() {
    let area = CGRect(x: 312, y: 67, width: 699, height: 1001)

    for scale in [1, 0.5] as [CGFloat] {
      let frame = MacWindowLayout.deviceFrame(of: phone, scale: scale, in: area)

      XCTAssertEqual(frame.size, phone)
      XCTAssertEqual(frame.midX, area.midX, accuracy: 1)
      XCTAssertEqual(frame.midY, area.midY, accuracy: 1)
      XCTAssertEqual(frame.minX, frame.minX.rounded())
      XCTAssertEqual(frame.minY, frame.minY.rounded())
    }
  }

  func testBezelIsTheDeviceAtItsScaleAndTheFrameAroundIt() {
    let deviceFrame = CGRect(x: 100, y: 100, width: 402, height: 874)
    let frameWidth = MacWindowLayout.deviceFrameWidth

    XCTAssertEqual(
      MacWindowLayout.bezelFrame(around: deviceFrame, scale: 1),
      deviceFrame.insetBy(dx: -frameWidth, dy: -frameWidth)
    )
    // The device scales about its centre, and its frame scales with it.
    XCTAssertEqual(
      MacWindowLayout.bezelFrame(around: deviceFrame, scale: 0.5),
      CGRect(x: 200.5, y: 318.5, width: 201, height: 437).insetBy(dx: -frameWidth / 2, dy: -frameWidth / 2)
    )
  }

  func testFramedDeviceKeepsThePreviewMarginWithZoomToFit() {
    let preview = CGRect(x: 312, y: 67, width: 699, height: 600)
    let scale = MacWindowLayout.fitScale(of: MacWindowLayout.framedSize(of: phone), in: preview)
    let bezel = bezel(of: phone, scale: scale, in: preview)

    XCTAssertTrue(preview.contains(bezel))
    XCTAssertEqual(bezel.minY - preview.minY, MacWindowLayout.previewMargin, accuracy: 1)
    XCTAssertEqual(preview.maxY - bezel.maxY, MacWindowLayout.previewMargin, accuracy: 1)
  }

  func testAreaWithTheRoomOfADeviceShowsItsWholeFrame() {
    for scale in [1, 0.75, 0.33] as [CGFloat] {
      let area = CGRect(origin: CGPoint(x: 312, y: 67), size: MacWindowLayout.room(ofDevice: phone, scale: scale))

      XCTAssertTrue(area.contains(bezel(of: phone, scale: scale, in: area)), "\(scale)")
    }
  }

  func testDeviceInAnAreaWithoutRoomKeepsItsFrameAtTheLeadingAndTheTopEdge() {
    let area = CGRect(x: 312, y: 67, width: 200, height: 300)
    let bezel = bezel(of: phone, scale: 1, in: area)

    XCTAssertEqual(bezel.minX, area.minX + MacWindowLayout.deviceMargin, accuracy: 1)
    XCTAssertEqual(bezel.minY, area.minY + MacWindowLayout.deviceMargin, accuracy: 1)
  }

  // MARK: - Zoom steps

  func testZoomStepsGoFromTheLeastFitScaleToTheSizeOfTheDevice() {
    let steps = MacWindowLayout.zoomSteps

    XCTAssertEqual(steps.first, MacWindowLayout.minimumFitScale)
    XCTAssertEqual(steps.last, 1)
    XCTAssertEqual(steps, steps.sorted())
    XCTAssertEqual(Set(steps).count, steps.count)
  }

  func testZoomInGoesToTheNextStepAboveTheScale() {
    XCTAssertEqual(MacWindowLayout.zoomStep(above: 0.5), 0.67)
    // Zoom to Fit shows a device at any scale.
    XCTAssertEqual(MacWindowLayout.zoomStep(above: 0.93), 1)
    XCTAssertEqual(MacWindowLayout.zoomStep(above: 0.05), MacWindowLayout.minimumFitScale)
  }

  func testZoomOutGoesToTheNextStepBelowTheScale() {
    XCTAssertEqual(MacWindowLayout.zoomStep(below: 1), 0.9)
    XCTAssertEqual(MacWindowLayout.zoomStep(below: 0.93), 0.9)
    XCTAssertEqual(MacWindowLayout.zoomStep(below: 0.5), 0.33)
  }

  func testZoomHasNoStepPastItsEnds() {
    XCTAssertNil(MacWindowLayout.zoomStep(above: 1))
    XCTAssertNil(MacWindowLayout.zoomStep(below: MacWindowLayout.minimumFitScale))
  }

  func testZoomStepLeavesAScaleThatShowsAsThatStep() {
    // Zoom to Fit can show a device a hair off a step. The title then names the step already.
    XCTAssertEqual(MacWindowLayout.zoomStep(above: 0.499), 0.67)
    XCTAssertEqual(MacWindowLayout.zoomStep(below: 0.501), 0.33)
  }

  // MARK: - Title

  func testSubtitleNamesTheDeviceTheSDKAndTheState() {
    XCTAssertEqual(
      MacWindowLayout.projectSubtitle(deviceName: "Phone", sdkVersion: "59.0.0", state: "Running"),
      "Phone · SDK 59 · Running"
    )
  }

  func testSubtitleLeavesOutWhatIsNotKnownYet() {
    XCTAssertEqual(
      MacWindowLayout.projectSubtitle(deviceName: "Tablet", sdkVersion: nil, state: "Loading"),
      "Tablet · Loading"
    )
    XCTAssertEqual(MacWindowLayout.projectSubtitle(deviceName: "Free", sdkVersion: "", state: nil), "Free")
  }

  func testSubtitleShowsAVersionWithoutNumbersAsItIs() {
    XCTAssertEqual(
      MacWindowLayout.projectSubtitle(deviceName: "Phone", sdkVersion: "UNVERSIONED", state: nil),
      "Phone · SDK UNVERSIONED"
    )
  }

  // MARK: - Control bar

  func testControlBarIsCentredBelowTheFrameOfTheDevice() {
    let preview = CGRect(x: 312, y: 67, width: 698, height: 800)
    let bezelFrame = CGRect(x: 500, y: 100, width: 300, height: 600)

    XCTAssertEqual(
      MacWindowLayout.controlBarFrame(below: bezelFrame, in: preview),
      CGRect(
        x: 650 - MacWindowLayout.controlBarWidth / 2,
        y: 700 + MacWindowLayout.controlBarSpacing,
        width: MacWindowLayout.controlBarWidth,
        height: MacWindowLayout.controlBarHeight
      )
    )
  }

  func testControlBarStaysInsideThePreview() {
    let preview = CGRect(x: 312, y: 67, width: 698, height: 800)
    let bezelFrame = CGRect(x: 322, y: 100, width: 60, height: 120)

    XCTAssertEqual(MacWindowLayout.controlBarFrame(below: bezelFrame, in: preview)?.minX, preview.minX)
  }

  func testControlBarHidesInAPreviewWithoutRoomBelowTheDevice() {
    let preview = CGRect(x: 312, y: 67, width: 698, height: 800)
    let bezelFrame = CGRect(x: 500, y: 100, width: 300, height: 740)

    XCTAssertNil(MacWindowLayout.controlBarFrame(below: bezelFrame, in: preview))
  }

  func testControlBarHidesInAPreviewNarrowerThanTheBar() {
    let preview = CGRect(x: 312, y: 67, width: MacWindowLayout.controlBarWidth - 1, height: 800)
    let bezelFrame = CGRect(x: 322, y: 100, width: 60, height: 120)

    XCTAssertNil(MacWindowLayout.controlBarFrame(below: bezelFrame, in: preview))
  }

  func testRoomOfTheControlBarHoldsItBelowADeviceThatTheWindowHolds() {
    for scale in [1, 0.5] as [CGFloat] {
      var previewSize = MacWindowLayout.room(ofDevice: phone, scale: scale)
      let deviceArea = CGRect(origin: CGPoint(x: 312, y: 67), size: previewSize)
      previewSize.height += MacWindowLayout.controlBarRoom
      let preview = CGRect(origin: deviceArea.origin, size: previewSize)
      let bezel = bezel(of: phone, scale: scale, in: deviceArea)

      let controlBarFrame = MacWindowLayout.controlBarFrame(below: bezel, in: preview)

      XCTAssertNotNil(controlBarFrame, "\(scale)")
      XCTAssertGreaterThanOrEqual(controlBarFrame?.minY ?? 0, bezel.maxY, "\(scale)")
      XCTAssertTrue(preview.contains(controlBarFrame ?? .zero), "\(scale)")
    }
  }

  func testControlBarIsBelowADeviceWithZoomToFitAndKeepsThePreviewMargin() {
    let preview = CGRect(x: 312, y: 67, width: 699, height: 600)
    var deviceArea = preview
    deviceArea.size.height -= MacWindowLayout.controlBarRoom
    let scale = MacWindowLayout.fitScale(of: MacWindowLayout.framedSize(of: phone), in: deviceArea)
    let bezel = bezel(of: phone, scale: scale, in: deviceArea)

    let controlBarFrame = MacWindowLayout.controlBarFrame(below: bezel, in: preview)

    XCTAssertEqual(controlBarFrame?.minY ?? 0, bezel.maxY + MacWindowLayout.controlBarSpacing, accuracy: 0.001)
    XCTAssertEqual(preview.maxY - (controlBarFrame?.maxY ?? 0), MacWindowLayout.previewMargin, accuracy: 1)
  }

  func testWindowKeepsRoomForTheControlBarAndTheDrawerBelowADevice() {
    XCTAssertEqual(
      MacWindowLayout.heightBelowDevice(isDeviceOnly: false, drawerHeight: 44),
      MacWindowLayout.controlBarRoom + 44
    )
    XCTAssertEqual(
      MacWindowLayout.heightBelowDevice(isDeviceOnly: false, drawerHeight: 0),
      MacWindowLayout.controlBarRoom
    )
  }

  func testDeviceOnlyNeedsNoRoomBelowTheDevice() {
    XCTAssertEqual(MacWindowLayout.heightBelowDevice(isDeviceOnly: true, drawerHeight: 0), 0)
  }

  func testSDKTitleNamesTheMajorVersion() {
    XCTAssertEqual(MacWindowLayout.sdkTitle("59.0.0"), "SDK 59")
    XCTAssertEqual(MacWindowLayout.sdkTitle("UNVERSIONED"), "SDK UNVERSIONED")
    XCTAssertNil(MacWindowLayout.sdkTitle(nil))
    XCTAssertNil(MacWindowLayout.sdkTitle(""))
  }

  // MARK: - Toolbar

  private func minimumSceneWidth(of layout: MacWindowLayout) -> CGFloat {
    return layout.minimumSceneWidth(projectControlsWidth: 400, leadingControlsWidth: 236, trailingControlsWidth: 190)
  }

  func testSceneOfAProjectHoldsItsControlsBetweenTheOpenSidePanes() {
    XCTAssertEqual(minimumSceneWidth(of: layout()), 312 + 400 + 390)
  }

  func testClosedSidePaneLeavesTheControlsOfItsEdgeBesideTheControlsOfAProject() {
    XCTAssertEqual(minimumSceneWidth(of: layout(showsInspector: false)), 312 + 400 + 190)
    XCTAssertEqual(minimumSceneWidth(of: layout(showsNavigator: false)), 236 + 400 + 390)
    XCTAssertEqual(minimumSceneWidth(of: layout(showsNavigator: false, showsInspector: false)), 236 + 400 + 190)
  }

  func testToolbarGapIsThePartOfAPaneBesideItsControlsInWholeMacPoints() {
    XCTAssertEqual(MacWindowLayout.toolbarGapWidth(paneWidth: 312, controlsMacWidth: 177, interfaceScale: 0.77), 64)
    XCTAssertEqual(MacWindowLayout.toolbarGapWidth(paneWidth: 390, controlsMacWidth: 131, interfaceScale: 0.77), 170)
    XCTAssertEqual(MacWindowLayout.toolbarGapWidth(paneWidth: 390, controlsMacWidth: 131, interfaceScale: 1), 259)
    // A pane narrower than its controls has no room for a gap.
    XCTAssertEqual(MacWindowLayout.toolbarGapWidth(paneWidth: 200, controlsMacWidth: 177, interfaceScale: 0.77), 0)
  }
}
