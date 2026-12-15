// Copyright 2015-present 650 Industries. All rights reserved.

/// A tab of the inspector of the Mac window.
enum MacInspectorTab: String, CaseIterable {
  /// The tools of the developer menu for the project in front.
  case developer
  /// The settings of Expo Go.
  case settings
  /// The versions of the project in front and of Expo Go.
  case info

  var title: String {
    switch self {
    case .developer: return "Developer"
    case .settings: return "Settings"
    case .info: return "Info"
    }
  }

  /// The icon of the tab in the toolbar.
  var symbolName: String {
    switch self {
    case .developer: return "wrench.and.screwdriver"
    case .settings: return "slider.horizontal.3"
    case .info: return "info.circle"
    }
  }
}

/// Whether the inspector shows, and at which tab. The toolbar has an icon for each tab. A click on
/// an icon opens the inspector at its tab, and a click on the icon of the tab that shows closes the
/// inspector.
struct MacInspectorTabs: Equatable {
  var isShown: Bool
  /// The tab chosen last. Home has no Developer tab: see `visibleTab`.
  var chosenTab: MacInspectorTab

  /// The tabs that have an icon in the toolbar. Home has no project to develop.
  static func tabs(isProjectInFront: Bool) -> [MacInspectorTab] {
    return isProjectInFront ? MacInspectorTab.allCases : [.settings, .info]
  }

  /// The tab that the open inspector shows. Home shows Settings in place of Developer, and the
  /// project gets Developer back.
  func visibleTab(isProjectInFront: Bool) -> MacInspectorTab {
    return Self.tabs(isProjectInFront: isProjectInFront).contains(chosenTab) ? chosenTab : .settings
  }

  /// The tab whose icon is selected. `nil` while the inspector is closed.
  func selectedTab(isProjectInFront: Bool) -> MacInspectorTab? {
    return isShown ? visibleTab(isProjectInFront: isProjectInFront) : nil
  }

  /// A click on the icon of `tab`.
  mutating func click(_ tab: MacInspectorTab, isProjectInFront: Bool) {
    if selectedTab(isProjectInFront: isProjectInFront) == tab {
      isShown = false
    } else {
      chosenTab = tab
      isShown = true
    }
  }
}
