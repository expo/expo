// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

extension Color {
  static let expoBlue = Color(red: 0.0, green: 0.46, blue: 1.0)

  static let expoSecondaryText = Color(.secondaryLabel)

  static let expoSystemBackground = Color(uiColor: .systemBackground)
  static let expoSecondarySystemBackground = Color(uiColor: .secondarySystemBackground)
  static let expoSecondarySystemGroupedBackground = Color(uiColor: .secondarySystemGroupedBackground)

  static let expoSystemGray4 = Color(uiColor: .systemGray4)
  static let expoSystemGray5 = Color(uiColor: .systemGray5)
  static let expoSystemGray6 = Color(uiColor: .systemGray6)
}

extension Font {
  static func expoCaption(_ size: CGFloat = 12) -> Font {
    return .system(size: size, weight: .medium, design: .default)
  }
}

struct BorderRadius {
  static let small: CGFloat = 4
  static let medium: CGFloat = 8
  static let large: CGFloat = 12
}

struct ExpoSectionHeaderStyle: ViewModifier {
  func body(content: Content) -> some View {
    content
      .font(.expoCaption())
      .foregroundColor(.expoSecondaryText)
      .textCase(.uppercase)
  }
}

extension View {
  func expoSectionHeader() -> some View {
    self.modifier(ExpoSectionHeaderStyle())
  }
}

enum ContentLayout {
  static let maxContentWidth: CGFloat = 600
  static let minColumnWidth: CGFloat = 420
  static let columnSpacing: CGFloat = 32
  // UIKit insets the large navigation title by this much in a regular-width window.
  static let regularWidthMargin: CGFloat = 20
#if targetEnvironment(macCatalyst)
  /// The space at each side of a section in the preview of the Mac window. About 32 Mac points.
  static let macPreviewMargin: CGFloat = 40
#endif

  static func contentWidth(for available: CGFloat) -> CGFloat {
    min(available, maxContentWidth)
  }

  /// Whether a window lines its content up with the large title, which UIKit keeps at the leading edge
  /// in a regular-width window, and puts Home in two columns where they fit. The iPhone keeps the
  /// centred single column in every orientation, although a large iPhone is regular width in landscape.
  static func usesRegularWidthLayout(
    horizontalSizeClass: UserInterfaceSizeClass?,
    idiom: UIUserInterfaceIdiom
  ) -> Bool {
    horizontalSizeClass == .regular && idiom != .phone
  }

  static func columnCount(for available: CGFloat, dynamicTypeSize: DynamicTypeSize = .large) -> Int {
    guard !dynamicTypeSize.isAccessibilitySize else {
      return 1
    }
    return available >= 2 * minColumnWidth + columnSpacing ? 2 : 1
  }

  static func columnWidth(for available: CGFloat, dynamicTypeSize: DynamicTypeSize = .large) -> CGFloat {
    guard columnCount(for: available, dynamicTypeSize: dynamicTypeSize) == 2 else {
      return contentWidth(for: available)
    }
    return contentWidth(for: (available - columnSpacing) / 2)
  }
}

extension View {
  func maxContentWidth() -> some View {
    frame(maxWidth: ContentLayout.maxContentWidth)
      .frame(maxWidth: .infinity)
  }

  /// Lays out the scrolling content of a tab: at most `maxWidth` wide and centred, or in line with
  /// the large title in the regular-width layout. Home passes `.infinity` because its layout caps
  /// each column.
  func tabContentLayout(maxWidth: CGFloat = ContentLayout.maxContentWidth) -> some View {
    modifier(TabContentLayout(maxWidth: maxWidth))
  }
}

private struct TabContentLayout: ViewModifier {
  let maxWidth: CGFloat
  @Environment(\.horizontalSizeClass) private var horizontalSizeClass

  func body(content: Content) -> some View {
#if targetEnvironment(macCatalyst)
    // The toolbar of the Mac window has the title, so a section has no large title to line up with.
    // It is centred in the preview, as Home is. A narrow Mac window is compact width, and a section
    // keeps its margin there.
    let alignment = Alignment.center
    let margin: CGFloat? = ContentLayout.macPreviewMargin
#else
    let isRegularWidth = ContentLayout.usesRegularWidthLayout(
      horizontalSizeClass: horizontalSizeClass,
      idiom: UIDevice.current.userInterfaceIdiom
    )
    let alignment = isRegularWidth ? Alignment.leading : .center
    let margin: CGFloat? = isRegularWidth ? ContentLayout.regularWidthMargin : nil
#endif
    content
      .frame(maxWidth: maxWidth)
      .frame(maxWidth: .infinity, alignment: alignment)
      .padding(.vertical)
      .padding(.horizontal, margin)
  }
}

struct ErrorBanner: View {
  let message: String

  var body: some View {
    HStack(spacing: 10) {
      Image(systemName: "exclamationmark.circle.fill")
        .font(.body)
      Text(message)
        .font(.callout)
    }
    .foregroundColor(.red)
    .padding(12)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Color.red.opacity(0.08))
    .clipShape(RoundedRectangle(cornerRadius: BorderRadius.medium))
  }
}
