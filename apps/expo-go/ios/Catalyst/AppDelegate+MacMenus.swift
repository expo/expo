// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import UIKit

extension AppDelegate {
  private static let freeDeviceSize = "free"
  /// The sections of Home, then Settings of the inspector. ⌘1 to ⌘4 follow this order, and the
  /// Account section has ⌘5.
  private static let viewMenuTabs = HomeTab.navigatorOrder + [.settings]

  override func buildMenu(with builder: UIMenuBuilder) {
    super.buildMenu(with: builder)
    guard builder.system == .main else {
      return
    }

    // The window has its own navigator, and its toolbar holds controls that have no other place.
    builder.remove(menu: .sidebar)
    builder.remove(menu: .toolbar)
    builder.insertChild(folderMenu, atStartOfMenu: .file)
    builder.insertChild(viewMenu, atStartOfMenu: .view)
    builder.insertSibling(projectMenu, afterMenu: .view)
    builder.insertSibling(deviceMenu, afterMenu: .minimizeAndZoom)
    builder.insertChild(devServerLogsMenu, atEndOfMenu: .window)
  }

  override func validate(_ command: UICommand) {
    super.validate(command)

    let window = MacWindowController.shared
    switch command.action {
    case #selector(toggleDeveloperMenu(_:)):
      command.title = DevMenuManager.shared.isVisible ? "Hide Developer Menu" : "Show Developer Menu"
      fallthrough
    case #selector(goHome(_:)), #selector(reloadProject(_:)), #selector(copyScreenshot(_:)):
      command.attributes = window.isProjectInFront ? [] : .disabled
    // Device Only hides the panes, so the titles do not offer to hide them.
    case #selector(toggleNavigatorPane(_:)):
      command.title = window.showsNavigator && !window.isDeviceOnly ? "Hide Navigator" : "Show Navigator"
      command.attributes = window.isDeviceOnly ? .disabled : []
    case #selector(toggleInspectorPane(_:)):
      command.title = window.showsInspector && !window.isDeviceOnly ? "Hide Inspector" : "Show Inspector"
      command.attributes = window.isDeviceOnly ? .disabled : []
    case #selector(zoomDeviceToFit(_:)), #selector(showDeviceAtActualSize(_:)):
      let isActualSize = command.action == #selector(showDeviceAtActualSize(_:))
      command.attributes = window.hasZoom && (!isActualSize || window.largestZoomStep == 1) ? [] : .disabled
      // In Device Only, the check stays at the zoom chosen for the full window.
      let shownZoomScale = window.isDeviceOnly ? window.chosenZoomScale : window.heldZoomScale
      command.state = shownZoomScale == (isActualSize ? 1 : nil) ? .on : .off
    case #selector(zoomDeviceIn(_:)):
      command.attributes = window.canZoomIn ? [] : .disabled
    case #selector(zoomDeviceOut(_:)):
      command.attributes = window.canZoomOut ? [] : .disabled
    case #selector(toggleDeviceOnly(_:)):
      command.attributes = window.isDeviceOnly || window.canShowDeviceOnly ? [] : .disabled
      command.state = window.isDeviceOnly ? .on : .off
    case #selector(selectDeviceSize(_:)):
      let devicePreset = devicePreset(of: command)
      // Device Only shows a device, so it does not have the Free size.
      let isAvailable = devicePreset.map(window.isAvailable) ?? !window.isDeviceOnly
      command.attributes = window.isProjectInFront && isAvailable ? [] : .disabled
      command.state = devicePreset == window.devicePreset ? .on : .off
      if let devicePreset {
        command.title = window.menuTitle(for: devicePreset)
      }
    case #selector(toggleFold(_:)):
      command.attributes = window.isProjectInFront && window.otherPosture != nil ? [] : .disabled
    case #selector(closeFolder(_:)):
      command.attributes = LocalProjectController.shared.folder != nil ? [] : .disabled
    case #selector(clearRecentFolders(_:)):
      command.attributes = LocalProjectController.shared.recentFolders.isEmpty ? .disabled : []
    case #selector(toggleDevServerLogs(_:)):
      command.title = window.showsDevServerLogs ? "Hide Dev Server Logs" : "Show Dev Server Logs"
      command.attributes = LocalProjectController.shared.folder != nil ? [] : .disabled
    default:
      break
    }
  }

  private var folderMenu: UIMenu {
    let recentFolders = LocalProjectController.shared.recentFolders.enumerated().map { index, folder in
      UICommand(title: folder.name, action: #selector(openRecentFolder(_:)), propertyList: index)
    }
    let clear = UICommand(title: "Clear Menu", action: #selector(clearRecentFolders(_:)))
    return UIMenu(options: .displayInline, children: [
      UIKeyCommand(title: "Open Folder…", action: #selector(openFolder(_:)), input: "o", modifierFlags: .command),
      UIMenu(title: "Open Recent", children: [
        UIMenu(options: .displayInline, children: recentFolders),
        UIMenu(options: .displayInline, children: [clear])
      ]),
      UICommand(title: "Close Folder", action: #selector(closeFolder(_:)))
    ])
  }

  private var devServerLogsMenu: UIMenu {
    return UIMenu(options: .displayInline, children: [
      UIKeyCommand(
        title: "Show Dev Server Logs",
        action: #selector(toggleDevServerLogs(_:)),
        input: "l",
        modifierFlags: [.command, .alternate]
      )
    ])
  }

  private var viewMenu: UIMenu {
    let panes = UIMenu(options: .displayInline, children: [
      UIKeyCommand(
        title: "Show Navigator",
        action: #selector(toggleNavigatorPane(_:)),
        input: "s",
        modifierFlags: [.command, .control]
      ),
      UIKeyCommand(
        title: "Show Inspector",
        action: #selector(toggleInspectorPane(_:)),
        input: "i",
        modifierFlags: [.command, .alternate]
      )
    ])
    let zoom = UIMenu(options: .displayInline, children: [
      UIKeyCommand(title: "Zoom to Fit", action: #selector(zoomDeviceToFit(_:)), input: "9", modifierFlags: .command),
      UIKeyCommand(
        title: "Actual Size",
        action: #selector(showDeviceAtActualSize(_:)),
        input: "0",
        modifierFlags: .command
      ),
      UIKeyCommand(title: "Zoom In", action: #selector(zoomDeviceIn(_:)), input: "+", modifierFlags: .command),
      // "+" needs Shift on many layouts, so ⌘= zooms in too, as in other Mac apps.
      UIKeyCommand(
        title: "Zoom In",
        image: nil,
        action: #selector(zoomDeviceIn(_:)),
        input: "=",
        modifierFlags: .command,
        // UIKit refuses two commands with one action unless their property lists differ.
        propertyList: "=",
        alternates: [],
        discoverabilityTitle: nil,
        attributes: .hidden,
        state: .off
      ),
      UIKeyCommand(title: "Zoom Out", action: #selector(zoomDeviceOut(_:)), input: "-", modifierFlags: .command)
    ])
    let deviceOnly = UIMenu(options: .displayInline, children: [
      UIKeyCommand(
        title: "Device Only",
        action: #selector(toggleDeviceOnly(_:)),
        input: "d",
        modifierFlags: [.command, .shift]
      )
    ])
    return UIMenu(options: .displayInline, children: [homeTabsMenu, panes, zoom, deviceOnly])
  }

  private var homeTabsMenu: UIMenu {
    let tabs = Self.viewMenuTabs.enumerated().map { index, tab in
      UIKeyCommand(
        title: tab.title,
        action: #selector(showHomeTab(_:)),
        input: "\(index + 1)",
        modifierFlags: .command,
        propertyList: index
      )
    }
    let account = UIKeyCommand(
      title: "Account",
      action: #selector(showAccountSection(_:)),
      input: "\(tabs.count + 1)",
      modifierFlags: .command
    )
    return UIMenu(options: .displayInline, children: tabs + [account])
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
      ),
      UIKeyCommand(
        title: "Copy Screenshot",
        action: #selector(copyScreenshot(_:)),
        input: "c",
        modifierFlags: [.command, .control]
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

  @objc private func copyScreenshot(_ sender: Any?) {
    _ = MacWindowController.shared.copyScreenshot()
  }

  @objc private func showHomeTab(_ command: UICommand) {
    guard let index = command.propertyList as? Int, Self.viewMenuTabs.indices.contains(index) else {
      return
    }
    let tab = Self.viewMenuTabs[index]
    if tab == .settings {
      MacWindowController.shared.showInspector(at: .settings)
    } else {
      MacWindowController.shared.showHomeTab(tab)
    }
  }

  @objc private func showAccountSection(_ sender: Any?) {
    MacWindowController.shared.showAccount()
  }

  @objc private func toggleNavigatorPane(_ sender: Any?) {
    MacWindowController.shared.showsNavigator.toggle()
  }

  @objc private func toggleInspectorPane(_ sender: Any?) {
    MacWindowController.shared.showsInspector.toggle()
  }

  @objc private func zoomDeviceToFit(_ sender: Any?) {
    MacWindowController.shared.select(zoomScale: nil)
  }

  @objc private func showDeviceAtActualSize(_ sender: Any?) {
    MacWindowController.shared.select(zoomScale: 1)
  }

  @objc private func zoomDeviceIn(_ sender: Any?) {
    MacWindowController.shared.zoomIn()
  }

  @objc private func zoomDeviceOut(_ sender: Any?) {
    MacWindowController.shared.zoomOut()
  }

  @objc private func toggleDeviceOnly(_ sender: Any?) {
    MacWindowController.shared.toggleDeviceOnly()
  }

  @objc private func selectDeviceSize(_ command: UICommand) {
    MacWindowController.shared.select(devicePreset(of: command))
  }

  @objc private func toggleFold(_ sender: Any?) {
    MacWindowController.shared.toggleFold()
  }

  @objc private func openFolder(_ sender: Any?) {
    LocalProjectController.shared.chooseFolder()
  }

  @objc private func openRecentFolder(_ command: UICommand) {
    let recentFolders = LocalProjectController.shared.recentFolders
    guard let index = command.propertyList as? Int, recentFolders.indices.contains(index) else {
      return
    }
    LocalProjectController.shared.openRecentFolder(recentFolders[index])
  }

  @objc private func clearRecentFolders(_ sender: Any?) {
    LocalProjectController.shared.clearRecentFolders()
  }

  @objc private func closeFolder(_ sender: Any?) {
    LocalProjectController.shared.closeFolder()
  }

  @objc private func toggleDevServerLogs(_ sender: Any?) {
    MacWindowController.shared.showsDevServerLogs.toggle()
  }
}
#endif
