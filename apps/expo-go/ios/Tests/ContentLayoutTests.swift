// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI
import XCTest
@testable import Expo_Go

final class ContentLayoutTests: XCTestCase {
  func testNarrowWindowUsesFullWidth() {
    XCTAssertEqual(ContentLayout.contentWidth(for: 466), 466)
  }

  func testWideWindowIsCappedAt600() {
    XCTAssertEqual(ContentLayout.contentWidth(for: 951), 600)
  }

  func testExactly600IsUnchanged() {
    XCTAssertEqual(ContentLayout.contentWidth(for: 600), 600)
  }

  func testPhoneWidthUsesOneColumn() {
    XCTAssertEqual(ContentLayout.columnCount(for: 370), 1)
  }

  func testHalfTiledMacWindowUsesOneColumn() {
    XCTAssertEqual(ContentLayout.columnCount(for: 592), 1)
  }

  func testTwoColumnsNeedRoomForBothColumnsAndTheGutter() {
    XCTAssertEqual(ContentLayout.columnCount(for: 871), 1)
    XCTAssertEqual(ContentLayout.columnCount(for: 872), 2)
  }

  func testOneColumnIsAsWideAsTheContent() {
    XCTAssertEqual(ContentLayout.columnWidth(for: 466), 466)
    XCTAssertEqual(ContentLayout.columnWidth(for: 800), 600)
  }

  func testTwoColumnsShareTheWidthLeftByTheGutter() {
    XCTAssertEqual(ContentLayout.columnWidth(for: 1012), 490)
  }

  func testEachOfTwoColumnsIsCappedAt600() {
    XCTAssertEqual(ContentLayout.columnWidth(for: 1553), 600)
  }

  func testAccessibilityTextSizesUseOneColumnAtAnyWidth() {
    XCTAssertEqual(ContentLayout.columnCount(for: 1012, dynamicTypeSize: .accessibility1), 1)
    XCTAssertEqual(ContentLayout.columnCount(for: 1553, dynamicTypeSize: .accessibility5), 1)
  }

  func testLargestStandardTextSizeKeepsTwoColumns() {
    XCTAssertEqual(ContentLayout.columnCount(for: 1012, dynamicTypeSize: .xxxLarge), 2)
  }

  func testOneColumnAtAccessibilityTextSizesIsCappedAt600() {
    XCTAssertEqual(ContentLayout.columnWidth(for: 1012, dynamicTypeSize: .accessibility1), 600)
  }

  func testRegularWidthIPadAndMacUseTheRegularWidthLayout() {
    XCTAssertTrue(ContentLayout.usesRegularWidthLayout(horizontalSizeClass: .regular, idiom: .pad))
    XCTAssertTrue(ContentLayout.usesRegularWidthLayout(horizontalSizeClass: .regular, idiom: .mac))
  }

  func testCompactWidthUsesTheCompactLayout() {
    XCTAssertFalse(ContentLayout.usesRegularWidthLayout(horizontalSizeClass: .compact, idiom: .pad))
    XCTAssertFalse(ContentLayout.usesRegularWidthLayout(horizontalSizeClass: nil, idiom: .pad))
  }

  // A large iPhone is regular width in landscape.
  func testIPhoneUsesTheCompactLayoutInEveryOrientation() {
    XCTAssertFalse(ContentLayout.usesRegularWidthLayout(horizontalSizeClass: .regular, idiom: .phone))
    XCTAssertFalse(ContentLayout.usesRegularWidthLayout(horizontalSizeClass: .compact, idiom: .phone))
  }
}
