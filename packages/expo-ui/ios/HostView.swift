// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

/// Coordinate space anchored at the `Host`'s SwiftUI root, which macOS measures hosted React Native
/// views from. iOS uses `HostingViewReference` instead, because this space starts after the
/// safe-area inset that `UIHostingController` applies to the root.
internal let expoHostCoordinateSpace = "expo.ui.host"

/// The enclosing `Host`'s UIKit view, which Yoga laid out. iOS measures hosted React Native views
/// from it.
internal final class HostingViewReference {
  weak var view: UIView?
}

/// The width the content of a `matchContents` host takes with no limit. `GeometryChangeModifier`
/// sends it to Yoga, which offers less when the parent is narrower.
internal final class IdealWidthReference {
  var width: CGFloat?
}

private struct HostingViewEnvironmentKey: EnvironmentKey {
  static let defaultValue: HostingViewReference? = nil
}

extension EnvironmentValues {
  var expoHostingView: HostingViewReference? {
    get { self[HostingViewEnvironmentKey.self] }
    set { self[HostingViewEnvironmentKey.self] = newValue }
  }
}

internal enum ExpoColorScheme: String, Enumerable {
  case light
  case dark

  func toColorScheme() -> ColorScheme {
    switch self {
    case .light:
      return .light
    case .dark:
      return .dark
    }
  }
}

internal enum ExpoLayoutDirection: String, Enumerable {
  case leftToRight
  case rightToLeft

  func toLayoutDirection() -> LayoutDirection {
    switch self {
    case .leftToRight:
      return .leftToRight
    case .rightToLeft:
      return .rightToLeft
    }
  }
}

internal final class HostViewProps: ExpoSwiftUI.ViewProps, ExpoSwiftUI.SafeAreaControllable, ExpoSwiftUI.HostingViewAware {
  @Field var useViewportSizeMeasurement: Bool = false
  @Field var colorScheme: ExpoColorScheme?
  @Field var seedColor: Color?
  @Field var layoutDirection: ExpoLayoutDirection = .leftToRight
  @Field var matchContentsHorizontal = false
  @Field var matchContentsVertical = false
  @Field var alignment: AlignmentOptions?
  @Field var ignoreSafeArea: ExpoSwiftUI.IgnoreSafeArea?
  @Field var modifiers: ModifierArray?
  var onLayoutContent = EventDispatcher()
  let hostingViewReference = HostingViewReference()
  let idealWidthReference = IdealWidthReference()
  var hostingView: UIView? {
    get { hostingViewReference.view }
    set { hostingViewReference.view = newValue }
  }
}

struct HostView: ExpoSwiftUI.View, ExpoSwiftUI.WithHostingView {
  @ObservedObject var props: HostViewProps

  var body: some View {
    let layoutDirection = props.layoutDirection.toLayoutDirection()
    let alignment = physicalAlignment(props.alignment?.toAlignment() ?? .topLeading, layoutDirection: layoutDirection)
    let fillHorizontal = !props.useViewportSizeMeasurement && !props.matchContentsHorizontal
    let fillVertical = !props.useViewportSizeMeasurement && !props.matchContentsVertical
    let pinHorizontal = !props.useViewportSizeMeasurement && props.matchContentsHorizontal
    let pinVertical = !props.useViewportSizeMeasurement && props.matchContentsVertical

    if #available(iOS 16.0, tvOS 16.0, macOS 13.0, *) {
      // swiftlint:disable:next identifier_name
      let HostLayout = hostLayout(alignment: alignment, layoutDirection: layoutDirection)
      HostLayout {
        Children()
      }
      .environment(\.expoHostingView, props.hostingViewReference)
      .environment(\.universalPercentageParent, true)
      .fixedSize(
        horizontal: props.useViewportSizeMeasurement && props.matchContentsHorizontal,
        vertical: props.useViewportSizeMeasurement && props.matchContentsVertical
      )
      .modifier(LayoutDirectionModifier(layoutDirection: layoutDirection))
      .modifier(ColorSchemeModifier(colorScheme: props.colorScheme?.toColorScheme()))
      .modifier(SeedColorModifier(seedColor: props.seedColor))
      .applyModifiers(
        props.modifiers,
        appContext: props.appContext,
        globalEventDispatcher: props.globalEventDispatcher
      )
      .modifier(GeometryChangeModifier(props: props))
      .modifier(FillAlignmentModifier(
        alignment: alignment,
        fillHorizontal: fillHorizontal,
        fillVertical: fillVertical,
        pinHorizontal: pinHorizontal,
        pinVertical: pinVertical
      ))
      .coordinateSpace(name: expoHostCoordinateSpace)
    } else {
      ZStack(alignment: alignment) {
        Children()
      }
      .environment(\.expoHostingView, props.hostingViewReference)
      .environment(\.universalPercentageParent, true)
      .fixedSize(horizontal: props.matchContentsHorizontal, vertical: props.matchContentsVertical)
      .modifier(LayoutDirectionModifier(layoutDirection: layoutDirection))
      .modifier(ColorSchemeModifier(colorScheme: props.colorScheme?.toColorScheme()))
      .modifier(SeedColorModifier(seedColor: props.seedColor))
      .applyModifiers(
        props.modifiers,
        appContext: props.appContext,
        globalEventDispatcher: props.globalEventDispatcher
      )
      .modifier(GeometryChangeModifier(props: props))
      .modifier(FillAlignmentModifier(
        alignment: alignment,
        fillHorizontal: fillHorizontal,
        fillVertical: fillVertical,
        pinHorizontal: pinHorizontal,
        pinVertical: pinVertical
      ))
      .coordinateSpace(name: expoHostCoordinateSpace)
    }
  }

  @available(iOS 16.0, tvOS 16.0, macOS 13.0, *)
  private func hostLayout(alignment: Alignment, layoutDirection: LayoutDirection) -> AnyLayout {
    if props.useViewportSizeMeasurement {
      return AnyLayout(ViewportSizeMeasurementLayout(layoutDirection: layoutDirection, hostingView: props.hostingView))
    }
    if props.matchContentsHorizontal || props.matchContentsVertical {
      return AnyLayout(MatchContentsLayout(
        alignment: alignment,
        matchHorizontal: props.matchContentsHorizontal,
        matchVertical: props.matchContentsVertical,
        idealWidth: props.idealWidthReference
      ))
    }
    return AnyLayout(ZStackLayout(alignment: alignment))
  }
}

/**
 Mirrors the horizontal edge of `alignment` for a right-to-left `Host`. `FillAlignmentModifier` sits
 outside `LayoutDirectionModifier`, so it reads leading and trailing in the hosting controller's
 own direction.
 */
private func physicalAlignment(_ alignment: Alignment, layoutDirection: LayoutDirection) -> Alignment {
  guard layoutDirection == .rightToLeft else {
    return alignment
  }
  if alignment.horizontal == .leading {
    return Alignment(horizontal: .trailing, vertical: alignment.vertical)
  }
  if alignment.horizontal == .trailing {
    return Alignment(horizontal: .leading, vertical: alignment.vertical)
  }
  return alignment
}

/**
 A Layout for `matchContents`. The content takes its ideal size, as under `fixedSize`, but no more
 width than the proposal, so a long text wraps inside the width Yoga offers instead of running past
 the host. A zero or nil width is a host that has no width yet, for example in a row, and sets no limit.
 */
@available(iOS 16.0, tvOS 16.0, macOS 13.0, *)
private struct MatchContentsLayout: Layout {
  let alignment: Alignment
  let matchHorizontal: Bool
  let matchVertical: Bool
  let idealWidth: IdealWidthReference

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let offered = contentProposal(for: proposal, subviews: subviews)
    return subviews.reduce(CGSize.zero) { size, subview in
      let fits = subview.sizeThatFits(offered)
      return CGSize(width: max(size.width, fits.width), height: max(size.height, fits.height))
    }
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let offered = contentProposal(for: proposal, subviews: subviews)
    let anchor = anchor
    let point = CGPoint(x: bounds.minX + bounds.width * anchor.x, y: bounds.minY + bounds.height * anchor.y)
    for subview in subviews {
      subview.place(at: point, anchor: anchor, proposal: offered)
    }
  }

  /// Where `alignment` puts a subview in the bounds, as `ZStackLayout` does.
  private var anchor: UnitPoint {
    var point = UnitPoint.center
    if alignment.horizontal == .leading {
      point.x = 0
    } else if alignment.horizontal == .trailing {
      point.x = 1
    }
    if alignment.vertical == .top {
      point.y = 0
    } else if alignment.vertical == .bottom {
      point.y = 1
    }
    return point
  }

  /// A nil axis proposes the ideal size, like `fixedSize`.
  private func contentProposal(for proposal: ProposedViewSize, subviews: Subviews) -> ProposedViewSize {
    var width = proposal.width
    if matchHorizontal {
      let ideal = subviews.reduce(CGFloat(0)) { max($0, $1.sizeThatFits(.unspecified).width) }
      idealWidth.width = ideal
      if let proposed = proposal.width, proposed > 0, proposed < ideal {
        width = proposed
      } else {
        width = nil
      }
    }
    return ProposedViewSize(width: width, height: matchVertical ? nil : proposal.height)
  }
}

/**
 A Layout designed for the `useViewportSizeMeasurement` behavior.
 If parent's proposedViewSize is zero or nil, it will try to use the viewport size to expand its children size.
 */
@available(iOS 16.0, tvOS 16.0, macOS 13.0, *)
private struct ViewportSizeMeasurementLayout: Layout {
  let layoutDirection: LayoutDirection
  weak var hostingView: UIView?

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let offered = measurementProposal(for: proposal)
    var resultWidth: CGFloat = 0
    var resultHeight: CGFloat = 0
    for view in subviews {
      let size = view.dimensions(in: offered)
      resultWidth = max(resultWidth, size.width)
      resultHeight = max(resultHeight, size.height)
    }
    return CGSize(width: resultWidth, height: resultHeight)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    // A child percentage applies to this proposal.
    // Offering `bounds` would use the measured result and apply the fraction again.
    let offered = measurementProposal(for: proposal)
    let isRTL = layoutDirection == .rightToLeft
    for subview in subviews {
      let origin: CGPoint
      if isRTL {
        let size = subview.dimensions(in: offered)
        origin = CGPoint(x: bounds.maxX - size.width, y: bounds.minY)
      } else {
        origin = bounds.origin
      }
      subview.place(at: origin, proposal: offered)
    }
  }

  /// A zero or nil axis uses the safe area.
  /// Placement offers this same size, so a percentage is applied once.
  private func measurementProposal(for proposal: ProposedViewSize) -> ProposedViewSize {
    let maxSize = safeAreaSize()
    let proposalWidth = proposal.width ?? 0
    let proposalHeight = proposal.height ?? 0
    return ProposedViewSize(
      width: proposalWidth > 0 ? proposalWidth : maxSize.width,
      height: proposalHeight > 0 ? proposalHeight : maxSize.height
    )
  }

  private func safeAreaSize() -> CGSize {
#if os(macOS)
    // `SceneGeometry` is built on `UIWindowScene`, which has no macOS counterpart. The closest
    // analogue to a window's safe area is its content layout rect, which excludes the title bar.
    let window = hostingView?.window ?? NSApplication.shared.keyWindow ?? NSApplication.shared.windows.first
    return window?.contentLayoutRect.size ?? .zero
#else
    return SceneGeometry.safeAreaSize(for: hostingView)
#endif
  }
}

/**
 A ViewModifier that listens for view size changes and dispatches the `onLayoutContent` event
 */
private struct GeometryChangeModifier: ViewModifier {
  let props: HostViewProps

  private func dispatchOnLayoutContent(_ size: CGSize) {
    if props.matchContentsHorizontal || props.matchContentsVertical {
      let width = props.idealWidthReference.width ?? size.width
      let styleWidth = props.matchContentsHorizontal ? NSNumber(value: Float(width)) : nil
      let styleHeight = props.matchContentsVertical ? NSNumber(value: Float(size.height)) : nil
      props.shadowNodeProxy.setStyleSize?(styleWidth, styleHeight)
    }

    props.onLayoutContent([
      "width": size.width,
      "height": size.height
    ])
  }

  func body(content: Content) -> some View {
    if #available(iOS 16.0, tvOS 16.0, macOS 13.0, *) {
      let idealWidth = props.idealWidthReference
      content.onGeometryChange(for: ContentGeometry.self, of: { proxy in
        ContentGeometry(size: proxy.size, idealWidth: idealWidth.width)
      }, action: {
        dispatchOnLayoutContent($0.size)
      })
    } else {
      content.overlay {
        GeometryReader { geometry in
          Color.clear
            .hidden()
            .onAppear {
              dispatchOnLayoutContent(geometry.size)
            }
            .onChange(of: geometry.size) { dispatchOnLayoutContent($0) }
        }
      }
    }
  }
}

/// Watched by `GeometryChangeModifier`. The ideal width is part of it, so that a content change that
/// keeps the frame of a `matchContents` host, for example a longer label that is cut off, still reaches Yoga.
private struct ContentGeometry: Equatable {
  let size: CGSize
  let idealWidth: CGFloat?
}

private struct FillAlignmentModifier: ViewModifier {
  let alignment: Alignment
  let fillHorizontal: Bool
  let fillVertical: Bool
  let pinHorizontal: Bool
  let pinVertical: Bool

  func body(content: Content) -> some View {
    if fillHorizontal || fillVertical || pinHorizontal || pinVertical {
      // When the content is larger than the proposal (a safe-area inset covers the host, or a
      // `matchContents` host still has the previous content size), the `0` minimums keep the
      // frame at the proposed size. Otherwise the frame grows to the content, and the hosting
      // controller centers it instead of keeping it at `alignment`.
      content.frame(
        minWidth: fillHorizontal || pinHorizontal ? 0 : nil,
        maxWidth: fillHorizontal || pinHorizontal ? .infinity : nil,
        minHeight: fillVertical || pinVertical ? 0 : nil,
        maxHeight: fillVertical || pinVertical ? .infinity : nil,
        alignment: alignment
      )
    } else {
      // Leave the view untouched (useViewportSizeMeasurement) so the layout proposal reaches the
      // content's own layout unmodified.
      content
    }
  }
}

private struct ColorSchemeModifier: ViewModifier {
  let colorScheme: ColorScheme?

  func body(content: Content) -> some View {
    if let colorScheme {
      content.environment(\.colorScheme, colorScheme)
    } else {
      content
    }
  }
}

private struct SeedColorModifier: ViewModifier {
  let seedColor: Color?

  func body(content: Content) -> some View {
    if let seedColor {
      content.tint(seedColor)
    } else {
      content
    }
  }
}

private struct LayoutDirectionModifier: ViewModifier {
  let layoutDirection: LayoutDirection?

  func body(content: Content) -> some View {
    if let layoutDirection {
      content.environment(\.layoutDirection, layoutDirection)
    } else {
      content
    }
  }
}
