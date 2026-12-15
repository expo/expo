// Copyright 2015-present 650 Industries. All rights reserved.

import UIKit

/// A device that a project takes the place of in the Mac window: its size, its size class and its
/// safe area. A device that folds has one preset for each posture.
enum DevicePreset: String, CaseIterable {
  case phone
  case largePhone
  case tablet
  case duoFolded
  case duoUnfolded

  /// The size of the project's window, in iOS points.
  var size: CGSize {
    switch self {
    case .phone: return CGSize(width: 402, height: 874)
    case .largePhone: return CGSize(width: 440, height: 956)
    case .tablet: return CGSize(width: 820, height: 1180)
    case .duoFolded: return CGSize(width: 466, height: 678)
    case .duoUnfolded: return CGSize(width: 669, height: 951)
    }
  }

  var horizontalSizeClass: UIUserInterfaceSizeClass {
    switch self {
    case .phone, .largePhone, .duoFolded: return .compact
    case .tablet, .duoUnfolded: return .regular
    }
  }

  /// The safe area of the device in portrait.
  var safeAreaInsets: UIEdgeInsets {
    switch self {
    case .phone: return UIEdgeInsets(top: 62, left: 0, bottom: 34, right: 0)
    case .largePhone: return UIEdgeInsets(top: 62, left: 0, bottom: 34, right: 0)
    case .tablet: return UIEdgeInsets(top: 32, left: 0, bottom: 20, right: 0)
    // The folded Duo has its status bar and camera in a rail at the trailing edge.
    case .duoFolded: return UIEdgeInsets(top: 0, left: 0, bottom: 34, right: 84)
    case .duoUnfolded: return UIEdgeInsets(top: 32, left: 0, bottom: 34, right: 0)
    }
  }

  /// The corner radii of a display, in iOS points.
  struct DisplayCorners: Equatable {
    let left: CGFloat
    let right: CGFloat

    init(left: CGFloat, right: CGFloat) {
      self.left = left
      self.right = right
    }

    init(radius: CGFloat) {
      self.init(left: radius, right: radius)
    }

    var isUniform: Bool {
      return left == right
    }
  }

  /// The corners of the display, measured from the display masks of the simulators of Xcode 27.2.
  var displayCorners: DisplayCorners {
    switch self {
    case .phone, .largePhone: return DisplayCorners(radius: 62)
    case .tablet: return DisplayCorners(radius: 18)
    // The folded Duo has its hinge at the left edge.
    case .duoFolded: return DisplayCorners(left: 8, right: 59)
    // The mask of the unfolded display, at the estimated size of this preset.
    case .duoUnfolded: return DisplayCorners(radius: 54)
    }
  }

  /// The corners of a project with the Free size, which is no device. Those of the tablet.
  static let freeDisplayCorners = DisplayCorners(radius: 18)

  /// No simulator could show the unfolded Duo, so its size class and its safe area are guesses.
  private var isEstimated: Bool {
    return self == .duoUnfolded
  }

  /// The posture that a device that folds takes when it folds or unfolds.
  var otherPosture: DevicePreset? {
    switch self {
    case .duoFolded: return .duoUnfolded
    case .duoUnfolded: return .duoFolded
    case .phone, .largePhone, .tablet: return nil
    }
  }

  var title: String {
    let dimensions = "\(Int(size.width)) × \(Int(size.height))"
    return isEstimated ? "\(name) (\(dimensions), estimated)" : "\(name) (\(dimensions))"
  }

  /// The name without the size, for the Device size pop-up of the Mac toolbar.
  var name: String {
    switch self {
    case .phone: return "Phone"
    case .largePhone: return "Large Phone"
    case .tablet: return "Tablet"
    case .duoFolded: return "Duo Folded"
    case .duoUnfolded: return "Duo Unfolded"
    }
  }
}

// MARK: - Place in the Mac window

extension DevicePreset {
  /// Where the project's window goes in a scene: centred in the space between the title bar and the
  /// log panel. A scene that is too small leaves the frame at the leading edge, right below the
  /// title bar.
  func frame(in sceneBounds: CGRect, titleBarHeight: CGFloat, logPanelHeight: CGFloat = 0) -> CGRect {
    let spareWidth = sceneBounds.width - size.width
    let spareHeight = sceneBounds.height - titleBarHeight - logPanelHeight - size.height
    return CGRect(
      x: sceneBounds.minX + max(0, (spareWidth / 2).rounded(.down)),
      y: sceneBounds.minY + titleBarHeight + max(0, (spareHeight / 2).rounded(.down)),
      width: size.width,
      height: size.height
    )
  }

  /// The smallest scene, in iOS points, that shows the whole preset below the title bar, and the log
  /// panel below it.
  func minimumSceneSize(titleBarHeight: CGFloat, logPanelHeight: CGFloat = 0) -> CGSize {
    return CGSize(width: size.width, height: size.height + titleBarHeight + logPanelHeight)
  }

  /// The smallest Mac window, in Mac points, whose scene is at least `minimumSceneSize`.
  func minimumWindowSize(titleBarHeight: CGFloat, logPanelHeight: CGFloat = 0, interfaceScale: CGFloat) -> CGSize {
    return minimumSceneSize(titleBarHeight: titleBarHeight, logPanelHeight: logPanelHeight)
      .macWindowSize(interfaceScale: interfaceScale)
  }
}

extension CGSize {
  /// The smallest Mac window, in Mac points, whose scene has at least this size in iOS points.
  /// `interfaceScale` is the number of Mac points per iOS point.
  ///
  /// A window measures whole Mac points, and the system rounds a minimum size up to them.
  func macWindowSize(interfaceScale: CGFloat) -> CGSize {
    return CGSize(width: (width * interfaceScale).rounded(.up), height: (height * interfaceScale).rounded(.up))
  }
}

// MARK: - Log panel

/// The dev server log panel. While a folder is open, it shows at the bottom of the Mac window, below
/// the project. Collapsed, it is a bar with the state of the dev server. Expanded, the log shows below
/// the bar, and the top edge of the panel changes its height.
enum LogPanel {
  static let barHeight: CGFloat = 44
  static let minimumExpandedHeight: CGFloat = 160
  static let defaultExpandedHeight: CGFloat = 300

  /// The bottom `height` of the scene, across its whole width.
  static func frame(in sceneBounds: CGRect, height: CGFloat) -> CGRect {
    return CGRect(x: sceneBounds.minX, y: sceneBounds.maxY - height, width: sceneBounds.width, height: height)
  }

  /// Where a project with the Free size goes: all of the space between the title bar and the panel.
  static func freeProjectFrame(in sceneBounds: CGRect, titleBarHeight: CGFloat, logPanelHeight: CGFloat) -> CGRect {
    return CGRect(
      x: sceneBounds.minX,
      y: sceneBounds.minY + titleBarHeight,
      width: sceneBounds.width,
      height: max(0, sceneBounds.height - titleBarHeight - logPanelHeight)
    )
  }

  /// The smallest height of the panel: the bar, or the bar and some of the log.
  static func minimumHeight(isExpanded: Bool) -> CGFloat {
    return isExpanded ? minimumExpandedHeight : barHeight
  }

  /// The height of the panel in a scene. An expanded panel takes `chosenHeight`, but leaves
  /// `projectHeight` free below the title bar, and keeps at least `minimumExpandedHeight`.
  static func height(
    isExpanded: Bool,
    chosenHeight: CGFloat,
    sceneHeight: CGFloat,
    titleBarHeight: CGFloat,
    projectHeight: CGFloat
  ) -> CGFloat {
    guard isExpanded else {
      return barHeight
    }
    let availableHeight = sceneHeight - titleBarHeight - projectHeight
    return max(minimumExpandedHeight, min(chosenHeight, availableHeight).rounded(.down))
  }
}

// MARK: - Fit on a display

extension DevicePreset {
  enum Fit: Equatable {
    case fits
    case tooWide
    case tooTall
    case tooLarge

    fileprivate var reason: String? {
      switch self {
      case .fits: return nil
      case .tooWide: return "too wide for this display"
      case .tooTall: return "too tall for this display"
      case .tooLarge: return "too large for this display"
      }
    }
  }

  /// The tallest title bar seen on macOS 27.2, in Mac points. The title bar starts shorter when a
  /// project opens at launch, and grows to this height when the project is regular width.
  static let tallTitleBarHeight: CGFloat = 52

  /// Whether the smallest window for this preset, and the log panel below it, fits the space a
  /// display has for windows. `usableSize` is that space in Mac points.
  ///
  /// A title bar shorter than `tallTitleBarHeight` counts as that height. A preset that fits only
  /// under the shorter title bar would lose its room when the title bar grows.
  func fit(
    inDisplayOf usableSize: CGSize,
    titleBarHeight: CGFloat,
    logPanelHeight: CGFloat = 0,
    interfaceScale: CGFloat
  ) -> Fit {
    return Self.fit(
      of: size,
      inDisplayOf: usableSize,
      titleBarHeight: titleBarHeight,
      logPanelHeight: logPanelHeight,
      interfaceScale: interfaceScale
    )
  }

  /// The same for any size that the window holds below the title bar, such as the room of a device
  /// with its frame.
  static func fit(
    of size: CGSize,
    inDisplayOf usableSize: CGSize,
    titleBarHeight: CGFloat,
    logPanelHeight: CGFloat,
    interfaceScale: CGFloat
  ) -> Fit {
    let tallTitleBarHeight = (Self.tallTitleBarHeight / interfaceScale).rounded(.down)
    let sceneSize = CGSize(
      width: size.width,
      height: size.height + max(titleBarHeight, tallTitleBarHeight) + logPanelHeight
    )
    let windowSize = sceneSize.macWindowSize(interfaceScale: interfaceScale)
    switch (windowSize.width <= usableSize.width, windowSize.height <= usableSize.height) {
    case (true, true): return .fits
    case (false, true): return .tooWide
    case (true, false): return .tooTall
    case (false, false): return .tooLarge
    }
  }

  func menuTitle(for fit: Fit) -> String {
    guard let reason = fit.reason else {
      return title
    }
    return "\(title) – \(reason)"
  }
}

extension CGRect {
  /// This window frame, grown to hold `size`. A window that grows along an axis moves along that
  /// axis only as far as it needs to stay inside `container`. Both frames have a top-left origin.
  func grown(toHold size: CGSize, inside container: CGRect) -> CGRect {
    var frame = self
    if width < size.width {
      frame.size.width = size.width
      frame.origin.x = max(container.minX, min(minX, container.maxX - size.width))
    }
    if height < size.height {
      frame.size.height = size.height
      frame.origin.y = max(container.minY, min(minY, container.maxY - size.height))
    }
    return frame
  }

  /// The index of the display that shows the largest part of this window frame, or `nil` when no
  /// display shows any of it.
  func indexOfDisplay(among displayFrames: [CGRect]) -> Int? {
    let shownAreas = displayFrames.map { displayFrame -> CGFloat in
      let shownFrame = intersection(displayFrame)
      return shownFrame.isNull ? 0 : shownFrame.width * shownFrame.height
    }
    guard let largestArea = shownAreas.max(), largestArea > 0 else {
      return nil
    }
    return shownAreas.firstIndex(of: largestArea)
  }
}
