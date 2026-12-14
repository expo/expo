// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import Combine
import UIKit

extension HomeTab {
  /// The tabs in sidebar order. ⌘1 to ⌘4 follow it.
  static let sidebarOrder: [HomeTab] = [.home, .learn, .diagnostics, .settings]

  /// Receives the tab chosen in the View menu. Home shows it.
  static let menuSelection = PassthroughSubject<HomeTab, Never>()
}

extension AppDelegate {
  private static let freeDeviceSize = "free"

  override func buildMenu(with builder: UIMenuBuilder) {
    super.buildMenu(with: builder)
    guard builder.system == .main else {
      return
    }

    builder.insertChild(homeTabsMenu, atStartOfMenu: .view)
    builder.insertSibling(projectMenu, afterMenu: .view)
    builder.insertSibling(deviceMenu, afterMenu: .minimizeAndZoom)
  }

  override func validate(_ command: UICommand) {
    super.validate(command)

    let window = MacWindowController.shared
    switch command.action {
    case #selector(toggleDeveloperMenu(_:)):
      command.title = DevMenuManager.shared.isVisible ? "Hide Developer Menu" : "Show Developer Menu"
      fallthrough
    case #selector(goHome(_:)), #selector(reloadProject(_:)):
      command.attributes = window.isProjectInFront ? [] : .disabled
    case #selector(showHomeTab(_:)):
      command.attributes = window.isProjectInFront ? .disabled : []
    case #selector(selectDeviceSize(_:)):
      let devicePreset = devicePreset(of: command)
      let fit = devicePreset.map(window.fit(of:)) ?? .fits
      command.attributes = window.isProjectInFront && fit == .fits ? [] : .disabled
      command.state = devicePreset == window.effectiveDevicePreset ? .on : .off
      if let devicePreset {
        command.title = devicePreset.menuTitle(for: fit)
      }
    case #selector(toggleFold(_:)):
      command.attributes = window.isProjectInFront && window.otherPosture != nil ? [] : .disabled
    default:
      break
    }
  }

  private var homeTabsMenu: UIMenu {
    let tabs = HomeTab.sidebarOrder.enumerated().map { index, tab in
      UIKeyCommand(
        title: tab.title,
        action: #selector(showHomeTab(_:)),
        input: "\(index + 1)",
        modifierFlags: .command,
        propertyList: index
      )
    }
    return UIMenu(options: .displayInline, children: tabs)
  }

  private var projectMenu: UIMenu {
    return UIMenu(title: "Project", children: [
      UIKeyCommand(title: "Go Home", action: #selector(goHome(_:)), input: "h", modifierFlags: [.command, .shift]),
      UIKeyCommand(title: "Reload", action: #selector(reloadProject(_:)), input: "r", modifierFlags: .command),
      UIKeyCommand(
        title: "Show Developer Menu",
        action: #selector(toggleDeveloperMenu(_:)),
        input: "d",
        modifierFlags: .command
      )
    ])
  }

  private var deviceMenu: UIMenu {
    let presets = DevicePreset.allCases.map {
      UICommand(title: $0.title, action: #selector(selectDeviceSize(_:)), propertyList: $0.rawValue)
    }
    let free = UICommand(title: "Free", action: #selector(selectDeviceSize(_:)), propertyList: Self.freeDeviceSize)
    return UIMenu(options: .displayInline, children: [
      UIMenu(title: "Device Size", children: [UIMenu(options: .displayInline, children: presets), free]),
      UIKeyCommand(
        title: "Fold / Unfold",
        action: #selector(toggleFold(_:)),
        input: "f",
        modifierFlags: [.command, .shift]
      )
    ])
  }

  private func devicePreset(of command: UICommand) -> DevicePreset? {
    return (command.propertyList as? String).flatMap(DevicePreset.init(rawValue:))
  }

  @objc private func goHome(_ sender: Any?) {
    DevMenuManager.shared.goHome()
  }

  @objc private func reloadProject(_ sender: Any?) {
    EXKernel.sharedInstance().reloadVisibleApp()
  }

  @objc private func toggleDeveloperMenu(_ sender: Any?) {
    DevMenuManager.shared.toggleMenu()
  }

  @objc private func showHomeTab(_ command: UICommand) {
    guard let index = command.propertyList as? Int, HomeTab.sidebarOrder.indices.contains(index) else {
      return
    }
    HomeTab.menuSelection.send(HomeTab.sidebarOrder[index])
  }

  @objc private func selectDeviceSize(_ command: UICommand) {
    MacWindowController.shared.select(devicePreset(of: command))
  }

  @objc private func toggleFold(_ sender: Any?) {
    MacWindowController.shared.toggleFold()
  }
}
#endif
