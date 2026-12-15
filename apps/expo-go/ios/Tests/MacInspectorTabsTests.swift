// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest

@testable import Expo_Go

final class MacInspectorTabsTests: XCTestCase {
  private func tabs(isShown: Bool, chosenTab: MacInspectorTab) -> MacInspectorTabs {
    return MacInspectorTabs(isShown: isShown, chosenTab: chosenTab)
  }

  func testProjectHasThreeTabsAndHomeHasNoDeveloperTab() {
    XCTAssertEqual(MacInspectorTabs.tabs(isProjectInFront: true), [.developer, .settings, .info])
    XCTAssertEqual(MacInspectorTabs.tabs(isProjectInFront: false), [.settings, .info])
  }

  func testEveryTabHasItsOwnTitleAndIcon() {
    XCTAssertEqual(MacInspectorTab.allCases.map(\.title), ["Developer", "Settings", "Info"])
    XCTAssertEqual(Set(MacInspectorTab.allCases.map(\.symbolName)).count, 3)
  }

  func testClickOpensTheInspectorAtTheTab() {
    var tabs = tabs(isShown: false, chosenTab: .developer)

    tabs.click(.info, isProjectInFront: true)

    XCTAssertEqual(tabs, self.tabs(isShown: true, chosenTab: .info))
    XCTAssertEqual(tabs.selectedTab(isProjectInFront: true), .info)
  }

  func testClickOnTheTabThatShowsClosesTheInspector() {
    var tabs = tabs(isShown: true, chosenTab: .settings)

    tabs.click(.settings, isProjectInFront: true)

    XCTAssertEqual(tabs, self.tabs(isShown: false, chosenTab: .settings))
    XCTAssertNil(tabs.selectedTab(isProjectInFront: true))
  }

  func testClickOnAnotherTabKeepsTheInspectorOpen() {
    var tabs = tabs(isShown: true, chosenTab: .developer)

    tabs.click(.settings, isProjectInFront: true)

    XCTAssertEqual(tabs, self.tabs(isShown: true, chosenTab: .settings))
  }

  func testClickOnTheChosenTabOfAClosedInspectorOpensIt() {
    var tabs = tabs(isShown: false, chosenTab: .developer)

    tabs.click(.developer, isProjectInFront: true)

    XCTAssertEqual(tabs, self.tabs(isShown: true, chosenTab: .developer))
  }

  func testHomeShowsSettingsInPlaceOfDeveloper() {
    let tabs = tabs(isShown: true, chosenTab: .developer)

    XCTAssertEqual(tabs.visibleTab(isProjectInFront: false), .settings)
    XCTAssertEqual(tabs.selectedTab(isProjectInFront: false), .settings)
    XCTAssertEqual(tabs.visibleTab(isProjectInFront: true), .developer)
  }

  func testHomeShowsInfoWhenItIsChosen() {
    XCTAssertEqual(tabs(isShown: true, chosenTab: .info).visibleTab(isProjectInFront: false), .info)
  }

  func testClickOnSettingsOnHomeClosesTheInspectorAndKeepsDeveloperForTheProject() {
    var tabs = tabs(isShown: true, chosenTab: .developer)

    tabs.click(.settings, isProjectInFront: false)

    XCTAssertEqual(tabs, self.tabs(isShown: false, chosenTab: .developer))
  }

  func testNoTabIsSelectedWhileTheInspectorIsClosed() {
    for tab in MacInspectorTab.allCases {
      XCTAssertNil(tabs(isShown: false, chosenTab: tab).selectedTab(isProjectInFront: true))
    }
  }
}
