// Copyright 2015-present 650 Industries. All rights reserved.

import CoreGraphics

/// The parts of the Mac window, in iOS points. The navigator and the inspector take the full height
/// at the leading and the trailing edge. The column between them has the toolbar under the title bar,
/// the preview below it, and the drawer at its bottom.
struct MacWindowLayout: Equatable {
  static let navigatorWidth: CGFloat = 312
  static let inspectorWidth: CGFloat = 390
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

  /// The title of the Zoom pop-up: the scale against the size of the device.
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
