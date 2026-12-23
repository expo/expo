// Copyright 2026-present 650 Industries. All rights reserved.

#if os(iOS) || os(tvOS)

import SwiftUI
import Testing
import UIKit

@testable import ExpoModulesCore

private final class ContentMatchingProps: ExpoSwiftUI.ViewProps, ExpoSwiftUI.ContentSizeMatching {
  var matchesContentSize = true
}

private struct FixedSizeView: ExpoSwiftUI.View {
  @ObservedObject var props: ContentMatchingProps

  var body: some SwiftUI.View {
    Color.clear.frame(width: 61, height: 28)
  }
}

@Suite("ExpoSwiftUI.HostingView")
@MainActor
struct SwiftUIHostingViewTests {
  let appContext = AppContext.create()

  @Test
  func `reports the ideal size of a content-matching host mounted outside a window`() {
    let (hostingView, styleSizes) = makeHostingView(matchesContentSize: true)

    UIView().addSubview(hostingView)

    #expect(styleSizes.values == [CGSize(width: 61, height: 28)])
  }

  @Test
  func `leaves the size of a host that doesn't match its content to its first render`() {
    let (hostingView, styleSizes) = makeHostingView(matchesContentSize: false)

    UIView().addSubview(hostingView)

    #expect(styleSizes.values.isEmpty)
  }

  @Test
  func `leaves the size of a host mounted in a window to its first render`() {
    let (hostingView, styleSizes) = makeHostingView(matchesContentSize: true)

    UIWindow().addSubview(hostingView)

    #expect(styleSizes.values.isEmpty)
  }

  private func makeHostingView(
    matchesContentSize: Bool
  ) -> (ExpoSwiftUI.HostingView<ContentMatchingProps, FixedSizeView>, StyleSizes) {
    let props = ContentMatchingProps()
    props.matchesContentSize = matchesContentSize
    let hostingView = ExpoSwiftUI.HostingView(viewType: FixedSizeView.self, props: props, appContext: appContext)
    let styleSizes = StyleSizes()
    props.shadowNodeProxy.setStyleSize = { width, height in
      styleSizes.values.append(CGSize(width: width?.doubleValue ?? 0, height: height?.doubleValue ?? 0))
    }
    return (hostingView, styleSizes)
  }
}

private final class StyleSizes {
  var values: [CGSize] = []
}

#endif
