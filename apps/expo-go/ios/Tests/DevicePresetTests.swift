// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest
@testable import Expo_Go

final class DevicePresetTests: XCTestCase {
  private let iPadIdiomScale: CGFloat = 0.77
  private let titleBarHeights: [CGFloat] = [41, 67]

  func testSizesAreInIOSPoints() {
    XCTAssertEqual(DevicePreset.phone.size, CGSize(width: 402, height: 874))
    XCTAssertEqual(DevicePreset.largePhone.size, CGSize(width: 440, height: 956))
    XCTAssertEqual(DevicePreset.tablet.size, CGSize(width: 820, height: 1180))
  }

  func testTitlesNameTheSize() {
    XCTAssertEqual(DevicePreset.phone.title, "Phone (402 × 874)")
    XCTAssertEqual(DevicePreset.largePhone.title, "Large Phone (440 × 956)")
    XCTAssertEqual(DevicePreset.tablet.title, "Tablet (820 × 1180)")
  }

  // MARK: - What the project sees of the device

  func testDuoSizesAreItsTwoDisplays() {
    XCTAssertEqual(DevicePreset.duoFolded.size, CGSize(width: 466, height: 678))
    XCTAssertEqual(DevicePreset.duoUnfolded.size, CGSize(width: 669, height: 951))
  }

  func testDuoTitlesNameThePostureAndMarkTheEstimate() {
    XCTAssertEqual(DevicePreset.duoFolded.title, "Duo Folded (466 × 678)")
    XCTAssertEqual(DevicePreset.duoUnfolded.title, "Duo Unfolded (669 × 951, estimated)")
  }

  func testPhonesAreCompactAndTabletsAreRegular() {
    XCTAssertEqual(DevicePreset.phone.horizontalSizeClass, .compact)
    XCTAssertEqual(DevicePreset.largePhone.horizontalSizeClass, .compact)
    XCTAssertEqual(DevicePreset.tablet.horizontalSizeClass, .regular)
    XCTAssertEqual(DevicePreset.duoFolded.horizontalSizeClass, .compact)
    XCTAssertEqual(DevicePreset.duoUnfolded.horizontalSizeClass, .regular)
  }

  func testSafeAreaInsetsAreThoseOfTheDeviceInPortrait() {
    XCTAssertEqual(DevicePreset.phone.safeAreaInsets, UIEdgeInsets(top: 62, left: 0, bottom: 34, right: 0))
    XCTAssertEqual(DevicePreset.largePhone.safeAreaInsets, UIEdgeInsets(top: 62, left: 0, bottom: 34, right: 0))
    XCTAssertEqual(DevicePreset.tablet.safeAreaInsets, UIEdgeInsets(top: 32, left: 0, bottom: 20, right: 0))
  }

  func testFoldedDuoKeepsContentOutOfTheRailAtItsTrailingEdge() {
    XCTAssertEqual(DevicePreset.duoFolded.safeAreaInsets, UIEdgeInsets(top: 0, left: 0, bottom: 34, right: 84))
  }

  func testUnfoldedDuoHasAStatusBarAndAHomeIndicator() {
    XCTAssertEqual(DevicePreset.duoUnfolded.safeAreaInsets, UIEdgeInsets(top: 32, left: 0, bottom: 34, right: 0))
  }

  func testOnlyTheDuoHasAnotherPosture() {
    XCTAssertEqual(DevicePreset.duoFolded.otherPosture, .duoUnfolded)
    XCTAssertEqual(DevicePreset.duoUnfolded.otherPosture, .duoFolded)
    XCTAssertNil(DevicePreset.phone.otherPosture)
    XCTAssertNil(DevicePreset.largePhone.otherPosture)
    XCTAssertNil(DevicePreset.tablet.otherPosture)
  }

  // MARK: - Frame in the scene

  func testFrameIsCentredBelowTheTitleBar() {
    let scene = CGRect(x: 0, y: 0, width: 1330, height: 998)
    XCTAssertEqual(
      DevicePreset.phone.frame(in: scene, titleBarHeight: 67),
      CGRect(x: 464, y: 95, width: 402, height: 874)
    )
    XCTAssertEqual(
      DevicePreset.phone.frame(in: scene, titleBarHeight: 41),
      CGRect(x: 464, y: 82, width: 402, height: 874)
    )
  }

  func testFrameKeepsThePresetSizeInEveryScene() {
    let scenes = [
      CGRect(x: 0, y: 0, width: 394, height: 920),
      CGRect(x: 0, y: 0, width: 1819, height: 1299),
      CGRect(x: 0, y: 0, width: 2493, height: 1251)
    ]
    for preset in DevicePreset.allCases {
      for scene in scenes {
        XCTAssertEqual(preset.frame(in: scene, titleBarHeight: 67).size, preset.size, preset.title)
      }
    }
  }

  func testFrameStartsOnWholePoints() {
    let frame = DevicePreset.largePhone.frame(in: CGRect(x: 0, y: 0, width: 1331, height: 1100), titleBarHeight: 67)
    XCTAssertEqual(frame.origin, CGPoint(x: 445, y: 105))
  }

  func testFrameInTheSmallestSceneStartsRightBelowTheTitleBar() {
    for preset in DevicePreset.allCases {
      let scene = CGRect(origin: .zero, size: preset.minimumSceneSize(titleBarHeight: 67))
      XCTAssertEqual(preset.frame(in: scene, titleBarHeight: 67).origin, CGPoint(x: 0, y: 67), preset.title)
    }
  }

  func testFrameNeverGoesUnderTheTitleBarOrOffTheLeadingEdge() {
    let frame = DevicePreset.tablet.frame(in: CGRect(x: 0, y: 0, width: 700, height: 600), titleBarHeight: 67)
    XCTAssertEqual(frame.origin, CGPoint(x: 0, y: 67))
  }

  // MARK: - Minimum sizes

  func testMinimumSceneAddsTheTitleBarToTheHeight() {
    XCTAssertEqual(DevicePreset.phone.minimumSceneSize(titleBarHeight: 67), CGSize(width: 402, height: 941))
    XCTAssertEqual(DevicePreset.largePhone.minimumSceneSize(titleBarHeight: 41), CGSize(width: 440, height: 997))
    XCTAssertEqual(DevicePreset.tablet.minimumSceneSize(titleBarHeight: 67), CGSize(width: 820, height: 1247))
  }

  func testMinimumWindowIsInWholeMacPoints() {
    XCTAssertEqual(
      DevicePreset.phone.minimumWindowSize(titleBarHeight: 67, interfaceScale: iPadIdiomScale),
      CGSize(width: 310, height: 725)
    )
    XCTAssertEqual(
      DevicePreset.largePhone.minimumWindowSize(titleBarHeight: 67, interfaceScale: iPadIdiomScale),
      CGSize(width: 339, height: 788)
    )
    XCTAssertEqual(
      DevicePreset.tablet.minimumWindowSize(titleBarHeight: 67, interfaceScale: iPadIdiomScale),
      CGSize(width: 632, height: 961)
    )
    XCTAssertEqual(
      DevicePreset.tablet.minimumWindowSize(titleBarHeight: 67, interfaceScale: 1),
      CGSize(width: 820, height: 1247)
    )
  }

  // Mac Catalyst rounded a scene up to whole iOS points on macOS 27.2.
  func testSceneOfTheMinimumWindowHoldsThePresetAndTheTitleBar() {
    for preset in DevicePreset.allCases {
      for titleBarHeight in titleBarHeights {
        let window = preset.minimumWindowSize(titleBarHeight: titleBarHeight, interfaceScale: iPadIdiomScale)
        let scene = CGSize(
          width: (window.width / iPadIdiomScale).rounded(.up),
          height: (window.height / iPadIdiomScale).rounded(.up)
        )
        XCTAssertGreaterThanOrEqual(scene.width, preset.size.width, preset.title)
        XCTAssertGreaterThanOrEqual(scene.height, preset.size.height + titleBarHeight, preset.title)
      }
    }
  }

  // MARK: - Display corners

  func testDisplayCornersAreThoseOfTheDevice() {
    XCTAssertEqual(DevicePreset.phone.displayCorners, DevicePreset.DisplayCorners(radius: 62))
    XCTAssertEqual(DevicePreset.largePhone.displayCorners, DevicePreset.DisplayCorners(radius: 62))
    XCTAssertEqual(DevicePreset.tablet.displayCorners, DevicePreset.DisplayCorners(radius: 18))
    XCTAssertEqual(DevicePreset.duoUnfolded.displayCorners, DevicePreset.DisplayCorners(radius: 54))
  }

  func testFoldedDuoHasAlmostSquareCornersAtItsHinge() {
    XCTAssertEqual(DevicePreset.duoFolded.displayCorners, DevicePreset.DisplayCorners(left: 8, right: 59))
    XCTAssertFalse(DevicePreset.duoFolded.displayCorners.isUniform)
    XCTAssertTrue(DevicePreset.phone.displayCorners.isUniform)
  }

  func testEveryDisplayCornerFitsItsDisplay() {
    for corners in DevicePreset.allCases.map(\.displayCorners) + [DevicePreset.freeDisplayCorners] {
      XCTAssertGreaterThan(corners.left, 0)
      XCTAssertGreaterThan(corners.right, 0)
    }
    for preset in DevicePreset.allCases {
      let corners = preset.displayCorners
      XCTAssertLessThanOrEqual(corners.left + corners.right, preset.size.width / 2, preset.title)
    }
  }

  func testFitOfASizeIsTheFitOfThePresetOfThatSize() {
    let usableSize = CGSize(width: 1512, height: 920)
    for preset in DevicePreset.allCases {
      for titleBarHeight in titleBarHeights {
        XCTAssertEqual(
          DevicePreset.fit(
            of: preset.size,
            inDisplayOf: usableSize,
            titleBarHeight: titleBarHeight,
            logPanelHeight: 44,
            interfaceScale: iPadIdiomScale
          ),
          preset.fit(inDisplayOf: usableSize, titleBarHeight: titleBarHeight, logPanelHeight: 44, interfaceScale: iPadIdiomScale),
          preset.title
        )
      }
    }
  }

  func testFrameAroundADeviceCanMakeItTooTallForADisplay() {
    // The phone and the tall title bar are 725 Mac points high.
    let usableSize = CGSize(width: 1512, height: 730)

    XCTAssertEqual(
      DevicePreset.fit(of: DevicePreset.phone.size, inDisplayOf: usableSize, titleBarHeight: 67, logPanelHeight: 0, interfaceScale: iPadIdiomScale),
      .fits
    )
    XCTAssertEqual(
      DevicePreset.fit(
        of: MacWindowLayout.room(ofDevice: DevicePreset.phone.size, scale: 1),
        inDisplayOf: usableSize,
        titleBarHeight: 67,
        logPanelHeight: 0,
        interfaceScale: iPadIdiomScale
      ),
      .tooTall
    )
  }

  // MARK: - Fit on a display

  func testEveryPresetFitsALargeDisplay() {
    let usableSize = CGSize(width: 1920, height: 963)
    for preset in DevicePreset.allCases {
      XCTAssertEqual(
        preset.fit(inDisplayOf: usableSize, titleBarHeight: 67, interfaceScale: iPadIdiomScale),
        .fits,
        preset.title
      )
    }
  }

  func testTabletIsTooTallForASmallLaptopDisplay() {
    let usableSize = CGSize(width: 1470, height: 919)
    XCTAssertEqual(
      DevicePreset.tablet.fit(inDisplayOf: usableSize, titleBarHeight: 67, interfaceScale: iPadIdiomScale),
      .tooTall
    )
    XCTAssertEqual(
      DevicePreset.largePhone.fit(inDisplayOf: usableSize, titleBarHeight: 67, interfaceScale: iPadIdiomScale),
      .fits
    )
  }

  func testWindowOfExactlyTheUsableSizeFits() {
    XCTAssertEqual(
      DevicePreset.tablet.fit(
        inDisplayOf: CGSize(width: 632, height: 961),
        titleBarHeight: 67,
        interfaceScale: iPadIdiomScale
      ),
      .fits
    )
  }

  func testTooWideAndTooLarge() {
    XCTAssertEqual(
      DevicePreset.tablet.fit(
        inDisplayOf: CGSize(width: 631, height: 1200),
        titleBarHeight: 67,
        interfaceScale: iPadIdiomScale
      ),
      .tooWide
    )
    XCTAssertEqual(
      DevicePreset.tablet.fit(
        inDisplayOf: CGSize(width: 600, height: 900),
        titleBarHeight: 67,
        interfaceScale: iPadIdiomScale
      ),
      .tooLarge
    )
  }

  // The title bar was 41 pt (32 Mac points) when a project opened at launch, and grew to 67 pt
  // (52 Mac points) when the project took the Tablet size, on macOS 27.2.
  func testFitCountsATitleBarThatCanStillGrow() {
    XCTAssertEqual(
      DevicePreset.tablet.fit(
        inDisplayOf: CGSize(width: 1470, height: 950),
        titleBarHeight: 41,
        interfaceScale: iPadIdiomScale
      ),
      .tooTall
    )
    XCTAssertEqual(
      DevicePreset.tablet.fit(inDisplayOf: CGSize(width: 1470, height: 1231), titleBarHeight: 32, interfaceScale: 1),
      .tooTall
    )
    XCTAssertEqual(
      DevicePreset.tablet.fit(inDisplayOf: CGSize(width: 1470, height: 1232), titleBarHeight: 32, interfaceScale: 1),
      .fits
    )
    XCTAssertEqual(
      DevicePreset.tablet.fit(
        inDisplayOf: CGSize(width: 1470, height: 970),
        titleBarHeight: 80,
        interfaceScale: iPadIdiomScale
      ),
      .tooTall
    )
  }

  func testMenuTitleGivesTheReasonAPresetDoesNotFit() {
    XCTAssertEqual(DevicePreset.tablet.menuTitle(for: .fits), "Tablet (820 × 1180)")
    XCTAssertEqual(DevicePreset.tablet.menuTitle(for: .tooTall), "Tablet (820 × 1180) – too tall for this display")
    XCTAssertEqual(DevicePreset.tablet.menuTitle(for: .tooWide), "Tablet (820 × 1180) – too wide for this display")
    XCTAssertEqual(DevicePreset.phone.menuTitle(for: .tooLarge), "Phone (402 × 874) – too large for this display")
  }

  // MARK: - Log panel

  private let logPanelScene = CGRect(x: 0, y: 0, width: 1330, height: 998)
  private let logPanelHeights = [LogPanel.barHeight, LogPanel.minimumExpandedHeight]

  func testLogPanelFillsTheBottomOfTheScene() {
    XCTAssertEqual(
      LogPanel.frame(in: logPanelScene, height: LogPanel.barHeight),
      CGRect(x: 0, y: 954, width: 1330, height: 44)
    )
  }

  func testDeviceIsCentredInTheSpaceAboveTheLogPanel() {
    XCTAssertEqual(
      DevicePreset.phone.frame(in: logPanelScene, titleBarHeight: 41, logPanelHeight: LogPanel.barHeight),
      CGRect(x: 464, y: 60, width: 402, height: 874)
    )
  }

  func testFreeProjectFillsTheSpaceAboveTheLogPanelBelowTheTitleBar() {
    XCTAssertEqual(
      LogPanel.freeProjectFrame(in: logPanelScene, titleBarHeight: 41, logPanelHeight: LogPanel.barHeight),
      CGRect(x: 0, y: 41, width: 1330, height: 913)
    )
  }

  func testCollapsedLogPanelIsTheBar() {
    XCTAssertEqual(
      LogPanel.height(isExpanded: false, chosenHeight: 300, sceneHeight: 1300, titleBarHeight: 41, projectHeight: 874),
      LogPanel.barHeight
    )
  }

  func testExpandedLogPanelTakesTheChosenHeightWhenTheSceneHasRoom() {
    XCTAssertEqual(
      LogPanel.height(isExpanded: true, chosenHeight: 300, sceneHeight: 1300, titleBarHeight: 41, projectHeight: 874),
      300
    )
  }

  func testExpandedLogPanelLeavesTheProjectItsHeight() {
    XCTAssertEqual(
      LogPanel.height(isExpanded: true, chosenHeight: 500, sceneHeight: 1300, titleBarHeight: 41, projectHeight: 874),
      385
    )
  }

  func testExpandedLogPanelKeepsItsMinimumHeight() {
    XCTAssertEqual(
      LogPanel.height(isExpanded: true, chosenHeight: 300, sceneHeight: 1000, titleBarHeight: 41, projectHeight: 874),
      LogPanel.minimumExpandedHeight
    )
  }

  func testMinimumSizesAddTheLogPanelToTheHeight() {
    XCTAssertEqual(
      DevicePreset.phone.minimumSceneSize(titleBarHeight: 67, logPanelHeight: LogPanel.barHeight),
      CGSize(width: 402, height: 985)
    )
    XCTAssertEqual(
      DevicePreset.tablet.minimumWindowSize(
        titleBarHeight: 67,
        logPanelHeight: LogPanel.minimumExpandedHeight,
        interfaceScale: iPadIdiomScale
      ),
      CGSize(width: 632, height: 1084)
    )
  }

  func testDeviceMeetsTheLogPanelInTheSmallestScene() {
    for preset in DevicePreset.allCases {
      for titleBarHeight in titleBarHeights {
        for logPanelHeight in logPanelHeights {
          let scene = CGRect(
            origin: .zero,
            size: preset.minimumSceneSize(titleBarHeight: titleBarHeight, logPanelHeight: logPanelHeight)
          )
          let device = preset.frame(in: scene, titleBarHeight: titleBarHeight, logPanelHeight: logPanelHeight)
          let logPanel = LogPanel.frame(in: scene, height: logPanelHeight)
          XCTAssertEqual(device.maxY, logPanel.minY, preset.title)
          XCTAssertEqual(logPanel.maxY, scene.maxY, preset.title)
          XCTAssertEqual(logPanel.width, scene.width, preset.title)
        }
      }
    }
  }

  func testSceneOfTheMinimumWindowHoldsThePresetAndTheLogPanel() {
    for preset in DevicePreset.allCases {
      for titleBarHeight in titleBarHeights {
        for logPanelHeight in logPanelHeights {
          let window = preset.minimumWindowSize(
            titleBarHeight: titleBarHeight,
            logPanelHeight: logPanelHeight,
            interfaceScale: iPadIdiomScale
          )
          let sceneHeight = (window.height / iPadIdiomScale).rounded(.up)
          XCTAssertGreaterThanOrEqual(sceneHeight, preset.size.height + titleBarHeight + logPanelHeight, preset.title)
        }
      }
    }
  }

  func testExpandedLogPanelCanMakeAPresetTooTall() {
    let usableSize = CGSize(width: 650, height: 900)
    XCTAssertEqual(
      DevicePreset.largePhone.fit(
        inDisplayOf: usableSize,
        titleBarHeight: 67,
        logPanelHeight: LogPanel.barHeight,
        interfaceScale: iPadIdiomScale
      ),
      .fits
    )
    XCTAssertEqual(
      DevicePreset.largePhone.fit(
        inDisplayOf: usableSize,
        titleBarHeight: 67,
        logPanelHeight: LogPanel.minimumExpandedHeight,
        interfaceScale: iPadIdiomScale
      ),
      .tooTall
    )
  }

  // MARK: - Growing the Mac window

  private let visibleFrame = CGRect(x: 0, y: 30, width: 1920, height: 963)

  func testWindowThatAlreadyHoldsTheSizeDoesNotChange() {
    let window = CGRect(x: 448, y: 162, width: 1024, height: 768)
    XCTAssertEqual(window.grown(toHold: CGSize(width: 303, height: 708), inside: visibleFrame), window)
    XCTAssertEqual(window.grown(toHold: CGSize(width: 1024, height: 768), inside: visibleFrame), window)
  }

  func testWindowGrowsFromItsTopLeftCornerWhenThereIsRoom() {
    let window = CGRect(x: 448, y: 62, width: 500, height: 500)
    XCTAssertEqual(
      window.grown(toHold: CGSize(width: 632, height: 800), inside: visibleFrame),
      CGRect(x: 448, y: 62, width: 632, height: 800)
    )
  }

  func testWindowMovesUpOnlyAsFarAsItNeedsToStayOnTheDisplay() {
    let window = CGRect(x: 448, y: 162, width: 1024, height: 768)
    XCTAssertEqual(
      window.grown(toHold: CGSize(width: 632, height: 961), inside: visibleFrame),
      CGRect(x: 448, y: 32, width: 1024, height: 961)
    )
  }

  func testWindowMovesLeftOnlyAsFarAsItNeedsToStayOnTheDisplay() {
    let window = CGRect(x: 1700, y: 162, width: 200, height: 800)
    XCTAssertEqual(
      window.grown(toHold: CGSize(width: 303, height: 708), inside: visibleFrame),
      CGRect(x: 1617, y: 162, width: 303, height: 800)
    )
  }

  func testWindowLargerThanTheDisplayStartsAtItsTopLeftCorner() {
    let window = CGRect(x: 448, y: 162, width: 400, height: 400)
    XCTAssertEqual(
      window.grown(toHold: CGSize(width: 2000, height: 1000), inside: visibleFrame),
      CGRect(x: 0, y: 30, width: 2000, height: 1000)
    )
  }

  func testWindowThatDoesNotGrowAlongAnAxisKeepsItsPositionOnThatAxis() {
    let window = CGRect(x: 1800, y: 900, width: 400, height: 300)
    XCTAssertEqual(
      window.grown(toHold: CGSize(width: 303, height: 708), inside: visibleFrame),
      CGRect(x: 1800, y: 285, width: 400, height: 708)
    )
  }

  // MARK: - Display of the Mac window

  private let displays = [
    CGRect(x: 0, y: 0, width: 1920, height: 1080),
    CGRect(x: 1920, y: -180, width: 2560, height: 1440)
  ]

  func testDisplayIsTheOneThatShowsMostOfTheWindow() {
    XCTAssertEqual(CGRect(x: 448, y: 162, width: 1024, height: 768).indexOfDisplay(among: displays), 0)
    XCTAssertEqual(CGRect(x: 2400, y: 100, width: 1024, height: 768).indexOfDisplay(among: displays), 1)
    XCTAssertEqual(CGRect(x: 1300, y: 162, width: 1024, height: 768).indexOfDisplay(among: displays), 0)
    XCTAssertEqual(CGRect(x: 1500, y: 162, width: 1024, height: 768).indexOfDisplay(among: displays), 1)
  }

  func testWindowOnNoDisplayHasNoDisplay() {
    XCTAssertNil(CGRect(x: 6000, y: 0, width: 1024, height: 768).indexOfDisplay(among: displays))
    XCTAssertNil(CGRect(x: 448, y: 162, width: 1024, height: 768).indexOfDisplay(among: []))
  }
}
