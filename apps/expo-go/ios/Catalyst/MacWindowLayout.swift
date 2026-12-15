// Copyright 2015-present 650 Industries. All rights reserved.

import CoreGraphics

/// The parts of the Mac window, in iOS points. The navigator and the inspector take the full height
/// at the leading and the trailing edge. The column between them has the toolbar under the title bar,
/// the preview below it, and the drawer at its bottom.
struct MacWindowLayout: Equatable {
  static let navigatorWidth: CGFloat = 312
  static let inspectorWidth: CGFloat = 390
  /// The least width of the Mac window with Home in front, in Mac points. The sections of Home are laid
  /// out for it.
  static let minimumHomeMacWidth: CGFloat = 375
  /// The least room that the preview keeps for Home or for a project.
  static let minimumPreviewSize = CGSize(width: 320, height: 320)
  /// The space that Zoom to Fit keeps free on each side of a device. 20 Mac points.
  static let previewMargin: CGFloat = 26
  /// Keeps a device visible in a preview that has no room for it.
  static let minimumFitScale: CGFloat = 0.1

  let sceneBounds: CGRect
  let titleBarHeight: CGFloat
  let showsNavigator: Bool
  let showsInspector: Bool

  var navigatorFrame: CGRect? {
    guard showsNavigator else {
      return nil
    }
    return CGRect(x: sceneBounds.minX, y: sceneBounds.minY, width: Self.navigatorWidth, height: sceneBounds.height)
  }

  var inspectorFrame: CGRect? {
    guard showsInspector else {
      return nil
    }
    return CGRect(
      x: sceneBounds.maxX - Self.inspectorWidth,
      y: sceneBounds.minY,
      width: Self.inspectorWidth,
      height: sceneBounds.height
    )
  }

  var sidePanesWidth: CGFloat {
    return (showsNavigator ? Self.navigatorWidth : 0) + (showsInspector ? Self.inspectorWidth : 0)
  }

  /// The column between the side panes, from the top of the scene to its bottom.
  var centerColumn: CGRect {
    return CGRect(
      x: sceneBounds.minX + (showsNavigator ? Self.navigatorWidth : 0),
      y: sceneBounds.minY,
      width: max(0, sceneBounds.width - sidePanesWidth),
      height: sceneBounds.height
    )
  }

  /// The part of the centre column that is under the title bar.
  var toolbarFrame: CGRect {
    var frame = centerColumn
    frame.size.height = titleBarHeight
    return frame
  }

  /// The part of the centre column between the toolbar and a drawer of `drawerHeight`.
  func previewFrame(drawerHeight: CGFloat) -> CGRect {
    var frame = centerColumn
    frame.origin.y += titleBarHeight
    frame.size.height = max(0, frame.height - titleBarHeight - drawerHeight)
    return frame
  }

  /// The smallest scene whose preview has `previewSize`, between the open side panes and above a
  /// drawer of `drawerHeight`.
  func minimumSceneSize(previewSize: CGSize, drawerHeight: CGFloat = 0) -> CGSize {
    return CGSize(width: sidePanesWidth + previewSize.width, height: titleBarHeight + previewSize.height + drawerHeight)
  }

  /// The scale at which Zoom to Fit shows a device in `preview`. The device keeps `previewMargin` free
  /// on each side and never shows larger than its size.
  static func fitScale(of deviceSize: CGSize, in preview: CGRect) -> CGFloat {
    let freeWidth = preview.width - 2 * previewMargin
    let freeHeight = preview.height - 2 * previewMargin
    return max(minimumFitScale, min(1, freeWidth / deviceSize.width, freeHeight / deviceSize.height))
  }

  /// Where Zoom to Fit puts a device before it scales the device: centred in `preview`, on whole
  /// points. The scale keeps the centre, so the scaled device is centred too.
  static func fitFrame(of deviceSize: CGSize, in preview: CGRect) -> CGRect {
    return CGRect(
      x: (preview.midX - deviceSize.width / 2).rounded(.down),
      y: (preview.midY - deviceSize.height / 2).rounded(.down),
      width: deviceSize.width,
      height: deviceSize.height
    )
  }

  // MARK: - Device frame

  /// The width of the frame that the window draws around a device, in the points of the device.
  static let deviceFrameWidth: CGFloat = 16
  /// The space that a device keeps free on each side of its frame while the window holds the device
  /// at a scale.
  static let deviceMargin: CGFloat = 10

  /// The size of a device with the frame around it.
  static func framedSize(of deviceSize: CGSize) -> CGSize {
    return CGSize(width: deviceSize.width + 2 * deviceFrameWidth, height: deviceSize.height + 2 * deviceFrameWidth)
  }

  /// The room that the window keeps for a device that it holds at `scale`: the device with its frame
  /// at that scale, and `deviceMargin` on each side. In whole points.
  static func room(ofDevice deviceSize: CGSize, scale: CGFloat) -> CGSize {
    let framedSize = framedSize(of: deviceSize)
    return CGSize(
      width: (framedSize.width * scale).rounded(.up) + 2 * deviceMargin,
      height: (framedSize.height * scale).rounded(.up) + 2 * deviceMargin
    )
  }

  /// Where a device goes to show at `scale` in `area`, before it scales about its centre: centred,
  /// on whole points. An area without the room of the device keeps the frame of the device at its
  /// leading and its top edge.
  static func deviceFrame(of deviceSize: CGSize, scale: CGFloat, in area: CGRect) -> CGRect {
    let room = room(ofDevice: deviceSize, scale: scale)
    let centerX = max(area.midX, area.minX + room.width / 2)
    let centerY = max(area.midY, area.minY + room.height / 2)
    return CGRect(
      x: (centerX - deviceSize.width / 2).rounded(.down),
      y: (centerY - deviceSize.height / 2).rounded(.down),
      width: deviceSize.width,
      height: deviceSize.height
    )
  }

  /// The outer edge of the frame around a device that shows in `deviceFrame` at `scale`. The device
  /// scales about its centre, and its frame scales with it.
  static func bezelFrame(around deviceFrame: CGRect, scale: CGFloat) -> CGRect {
    let width = (deviceFrame.width + 2 * deviceFrameWidth) * scale
    let height = (deviceFrame.height + 2 * deviceFrameWidth) * scale
    return CGRect(x: deviceFrame.midX - width / 2, y: deviceFrame.midY - height / 2, width: width, height: height)
  }

  /// The size that a project has for React Native. Home shows in the project's window at the size of
  /// the preview. A project that keeps running behind Home keeps the size that it had in front.
  static func projectSize(windowSize: CGSize, isProjectInFront: Bool, lastProjectSize: CGSize) -> CGSize {
    return isProjectInFront ? windowSize : lastProjectSize
  }

  /// The most height that a drag of its top edge gives the expanded drawer.
  ///
  /// With Zoom to Fit, the Free size and Home, the preview gets smaller, down to its least height.
  /// With Actual Size, the preview keeps the height of the device, `actualSizeDeviceHeight`, and the
  /// Mac window grows at its bottom edge to hold the drawer. `tallestSceneHeight` is the height of
  /// the scene when that edge is at the bottom of the display.
  static func maximumDrawerHeight(
    sceneHeight: CGFloat,
    titleBarHeight: CGFloat,
    actualSizeDeviceHeight: CGFloat?,
    tallestSceneHeight: CGFloat
  ) -> CGFloat {
    guard let actualSizeDeviceHeight else {
      return sceneHeight - titleBarHeight - minimumPreviewSize.height
    }
    return max(sceneHeight, tallestSceneHeight) - titleBarHeight - actualSizeDeviceHeight
  }

  /// The height that the scene needs below the title bar for a preview of `previewHeight` above a
  /// drawer of `drawerHeight`. `nil` when the scene has that height now, so that the Mac window does
  /// not grow.
  ///
  /// UIKit rounds the size of a scene up to whole points, and the Mac window for a size of the scene
  /// rounds up again. So a window that grows to hold the height that its scene has gets one Mac point
  /// higher each time, and at the bottom of the display it moves up by that point.
  func sceneHeightToGrowTo(previewHeight: CGFloat, drawerHeight: CGFloat) -> CGFloat? {
    let height = titleBarHeight + previewHeight + drawerHeight
    return height > sceneBounds.height ? height : nil
  }

  // MARK: - Toolbar

  /// The least width of a scene whose toolbar holds the controls of a project, `projectControlsMacWidth`
  /// wide in Mac points, between the side panes. Home has no such controls. A closed pane leaves the
  /// controls of its edge of the title bar in the toolbar, so the controls of a project need their room
  /// beside those. The items over an open pane end on the whole Mac point after its edge: see
  /// `toolbarGapWidth`.
  func minimumSceneWidth(
    projectControlsMacWidth: CGFloat,
    leadingControlsWidth: CGFloat,
    trailingControlsWidth: CGFloat,
    interfaceScale: CGFloat
  ) -> CGFloat {
    let leadingMacWidth = showsNavigator
      ? (Self.navigatorWidth * interfaceScale).rounded(.up)
      : leadingControlsWidth * interfaceScale
    let trailingMacWidth = showsInspector
      ? (Self.inspectorWidth * interfaceScale).rounded(.up)
      : trailingControlsWidth * interfaceScale
    return (leadingMacWidth + projectControlsMacWidth + trailingMacWidth) / interfaceScale
  }

  /// A change of the items of a toolbar, by their identifiers.
  enum ToolbarChange<Identifier: Hashable>: Equatable {
    case insert(Identifier, at: Int)
    case remove(at: Int)
  }

  /// The changes that turn the items that a toolbar shows, `shownIdentifiers`, into `neededIdentifiers`
  /// by inserting and removing `gaps` only. None while the other items differ: the toolbar is then on
  /// its way to other items.
  static func toolbarGapChanges<Identifier: Hashable>(
    from shownIdentifiers: [Identifier],
    to neededIdentifiers: [Identifier],
    gaps: Set<Identifier>
  ) -> [ToolbarChange<Identifier>] {
    let isItem = { (identifier: Identifier) in !gaps.contains(identifier) }
    guard shownIdentifiers.filter(isItem) == neededIdentifiers.filter(isItem) else {
      return []
    }
    var shownIdentifiers = shownIdentifiers
    var changes: [ToolbarChange<Identifier>] = []
    var position = 0
    for identifier in neededIdentifiers {
      while position < shownIdentifiers.count && shownIdentifiers[position] != identifier
        && gaps.contains(shownIdentifiers[position]) {
        changes.append(.remove(at: position))
        shownIdentifiers.remove(at: position)
      }
      if position == shownIdentifiers.count || shownIdentifiers[position] != identifier {
        changes.append(.insert(identifier, at: position))
        shownIdentifiers.insert(identifier, at: position)
      }
      position += 1
    }
    while position < shownIdentifiers.count {
      changes.append(.remove(at: position))
      shownIdentifiers.remove(at: position)
    }
    return changes
  }

  /// The width of the gap that keeps the controls of a project out of the head of a side pane: the
  /// part of the pane beside the controls that the title bar shows at that edge. In whole Mac points,
  /// which the title bar measures its items in, as it does `controlsMacWidth`.
  static func toolbarGapWidth(paneWidth: CGFloat, controlsMacWidth: CGFloat, interfaceScale: CGFloat) -> CGFloat {
    return max(0, (paneWidth * interfaceScale - controlsMacWidth).rounded(.up))
  }

  // MARK: - Control bar

  /// The control bar that floats below a device.
  static let controlBarHeight: CGFloat = 44
  /// The room for the capsule of the bar and the Fold button beside it.
  static let controlBarWidth: CGFloat = 220
  /// The space between the frame of a device and the control bar.
  static let controlBarSpacing: CGFloat = 14
  /// The height that the preview keeps for the control bar below the room of a device. The bar then
  /// has the same space below it as the device has around its frame.
  static let controlBarRoom = controlBarSpacing + controlBarHeight

  /// The height that a window keeps below the room of a device to show the whole device: the
  /// control bar and the drawer. Device Only has no drawer, and it gives up the control bar before
  /// it gives up a device.
  static func heightBelowDevice(isDeviceOnly: Bool, drawerHeight: CGFloat) -> CGFloat {
    return isDeviceOnly ? 0 : controlBarRoom + drawerHeight
  }

  /// Where the control bar goes: below the frame of the device and centred on it, inside `preview`.
  /// `nil` when the preview has no room for the bar below the device, so that the bar never covers
  /// the device.
  static func controlBarFrame(below bezelFrame: CGRect, in preview: CGRect) -> CGRect? {
    let minY = bezelFrame.maxY + controlBarSpacing
    guard preview.width >= controlBarWidth, minY + controlBarHeight <= preview.maxY else {
      return nil
    }
    let minX = bezelFrame.midX - controlBarWidth / 2
    return CGRect(
      x: max(preview.minX, min(minX, preview.maxX - controlBarWidth)),
      y: minY,
      width: controlBarWidth,
      height: controlBarHeight
    )
  }

  // MARK: - Title

  /// The line under the name of a project in the toolbar: its device size, the major version of its
  /// SDK and its state. A part that is not known yet is left out.
  static func projectSubtitle(deviceName: String, sdkVersion: String?, state: String?) -> String {
    return [deviceName, sdkTitle(sdkVersion), state].compactMap { $0 }.joined(separator: " · ")
  }

  /// The major version of an SDK, as the title bar and the navigator name it. `nil` without a version.
  static func sdkTitle(_ sdkVersion: String?) -> String? {
    return sdkVersion?.split(separator: ".").first.map { "SDK \($0)" }
  }

  // MARK: - Zoom

  /// The scales that Zoom In and Zoom Out go through, from the least scale of Zoom to Fit to the
  /// size of the device.
  static let zoomSteps: [CGFloat] = [minimumFitScale, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1]
  /// A scale this close to a step shows as that step, because the title names whole percents.
  private static let zoomStepTolerance: CGFloat = 0.005

  /// The step that Zoom In goes to from `scale`. `nil` at the size of the device.
  static func zoomStep(above scale: CGFloat) -> CGFloat? {
    return zoomSteps.first { $0 > scale + zoomStepTolerance }
  }

  /// The step that Zoom Out goes to from `scale`. `nil` at the least scale.
  static func zoomStep(below scale: CGFloat) -> CGFloat? {
    return zoomSteps.last { $0 < scale - zoomStepTolerance }
  }

  /// The scale against the size of the device, as the Zoom menu and its tooltip name it.
  static func zoomTitle(scale: CGFloat, isFit: Bool) -> String {
    let percent = "\(Int((scale * 100).rounded()))%"
    return isFit ? "Fit · \(percent)" : percent
  }
}

extension CGRect {
  /// This window frame at `size`, for Device Only. The window keeps its top edge and its horizontal
  /// centre, and moves only as far as it must to stay inside `container`. Both frames have a top-left
  /// origin.
  func resized(to size: CGSize, inside container: CGRect) -> CGRect {
    let x = (midX - size.width / 2).rounded()
    return CGRect(
      x: max(container.minX, min(x, container.maxX - size.width)),
      y: max(container.minY, min(minY, container.maxY - size.height)),
      width: size.width,
      height: size.height
    )
  }
}
