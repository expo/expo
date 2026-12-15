// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

extension CGFloat {
  /// A length in Mac points, as the iOS points that draw at that length. Mac Catalyst draws the
  /// window at 77 % of its size.
  var macPoints: CGFloat {
    return self / 0.77
  }
}

/// The text of the panes of the Mac window, at the sizes of other Mac apps. The text styles of iOS
/// draw at 77 % of their size, which makes a caption 9 Mac points.
extension Font {
  static func mac(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
    return .system(size: size.macPoints, weight: weight)
  }

  /// The text of a row.
  static let macBody = mac(13)
  /// The title of a pane, and a name that stands out in a row.
  static let macHeadline = mac(13, weight: .semibold)
  /// The second line of a row, and a detail at its trailing edge.
  static let macSubheadline = mac(11)
  /// The header of a section.
  static let macSectionHeader = mac(11, weight: .semibold)
}
#endif
