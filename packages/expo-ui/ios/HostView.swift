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

internal final class HostViewProps: ExpoSwiftUI.ViewProps, ExpoSwiftUI.SafeAreaControllable, ExpoSwiftUI.HostingViewAware, ExpoSwiftUI.ContentSizeMatching {
  @Field var useViewportSizeMeasurement: Bool = false
  @Field var colorScheme: ExpoColorScheme?
  @Field var seedColor: Color?
  @Field var layoutDirection: ExpoLayoutDirection = .leftToRight
  @Field var matchContentsHorizontal = false
  @Field var matchContentsVertical = false
  @Field var fitContentsHorizontal = false
  @Field var fitContentsVertical = false
  @Field var alignment: AlignmentOptions?
  @Field var ignoreSafeArea: ExpoSwiftUI.IgnoreSafeArea?
  @Field var modifiers: ModifierArray?
  var onLayoutContent = EventDispatcher()
  let hostingViewReference = HostingViewReference()
  var hostingView: UIView? {
    get { hostingViewReference.view }
    set { hostingViewReference.view = newValue }
  }
  var matchesContentSize: Bool {
    matchContentsHorizontal && matchContentsVertical && !fitContentsHorizontal && !fitContentsVertical
      && !useViewportSizeMeasurement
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
      let HostLayout = props.useViewportSizeMeasurement
        ? AnyLayout(ViewportSizeMeasurementLayout(layoutDirection: layoutDirection, hostingView: props.hostingView))
        : AnyLayout(ZStackLayout(alignment: alignment))
      let fitHorizontal = !props.useViewportSizeMeasurement && props.fitContentsHorizontal
      let fitVertical = !props.useViewportSizeMeasurement && props.fitContentsVertical
      let fitsContents = fitHorizontal || fitVertical
      Group {
        if fitsContents {
          FitContentsLayout(fitHorizontal: fitHorizontal, fitVertical: fitVertical) {
            // The probe must measure the content with the host modifiers, such as `padding`.
            HostLayout {
              Children()
            }
            .modifier(LayoutDirectionModifier(layoutDirection: layoutDirection))
            .modifier(ColorSchemeModifier(colorScheme: props.colorScheme?.toColorScheme()))
            .modifier(SeedColorModifier(seedColor: props.seedColor))
            .applyModifiers(
              props.modifiers,
              appContext: props.appContext,
              globalEventDispatcher: props.globalEventDispatcher
            )
            FitContentsProbe(props: props)
          }
        } else {
          HostLayout {
            Children()
          }
        }
      }
      .environment(\.expoHostingView, props.hostingViewReference)
      .environment(\.universalPercentageParent, true)
      .fixedSize(
        horizontal: props.matchContentsHorizontal && !fitHorizontal,
        vertical: props.matchContentsVertical && !fitVertical
      )
      .modifier(LayoutDirectionModifier(layoutDirection: layoutDirection))
      .modifier(ColorSchemeModifier(colorScheme: props.colorScheme?.toColorScheme()))
      .modifier(SeedColorModifier(seedColor: props.seedColor))
      .applyModifiers(
        fitsContents ? nil : props.modifiers,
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
 Sizes the host content like CSS `fit-content` on each fit axis: the content takes its ideal size,
 but not more than the size that Yoga gave the host. The second subview, when present, is a
 `FitContentsProbe`. It gets the size that Yoga must give the host, so a change of that size reaches
 Yoga in the same layout pass.
 */
@available(iOS 16.0, tvOS 16.0, macOS 13.0, *)
private struct FitContentsLayout: Layout {
  let fitHorizontal: Bool
  let fitVertical: Bool

  private struct Measurement {
    let fitted: CGSize
    let proposal: ProposedViewSize
    let styleSize: CGSize
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let content = subviews.first else {
      return .zero
    }
    return measure(content, proposal: proposal).fitted
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    guard let content = subviews.first else {
      return
    }
    let measurement = measure(content, proposal: proposal)
    content.place(at: bounds.origin, anchor: .topLeading, proposal: measurement.proposal)
    if subviews.count > 1 {
      subviews[1].place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(measurement.styleSize))
    }
  }

  private func measure(_ content: LayoutSubview, proposal: ProposedViewSize) -> Measurement {
    var width = proposal.width
    var idealWidth: CGFloat = 0
    if fitHorizontal {
      idealWidth = content.sizeThatFits(ProposedViewSize(width: nil, height: fitVertical ? nil : proposal.height)).width
      width = min(idealWidth, bounded(proposal.width) ?? idealWidth)
    }
    var height = proposal.height
    var idealHeight: CGFloat = 0
    if fitVertical {
      // Before Yoga gets the first style size, it can give the host a width of 0. A height
      // measured at that width is the height of a label with one character on each line.
      let widthForHeight = fitHorizontal && width == 0 ? idealWidth : width
      idealHeight = content.sizeThatFits(ProposedViewSize(width: widthForHeight, height: nil)).height
      height = min(idealHeight, bounded(proposal.height) ?? idealHeight)
    }
    let contentProposal = ProposedViewSize(width: width, height: height)
    let fitted = content.sizeThatFits(contentProposal)
    return Measurement(
      fitted: fitted,
      proposal: contentProposal,
      styleSize: CGSize(
        width: fitHorizontal ? idealWidth : fitted.width,
        height: fitVertical ? idealHeight : fitted.height
      )
    )
  }

  private func bounded(_ value: CGFloat?) -> CGFloat? {
    guard let value, value.isFinite else {
      return nil
    }
    return value
  }
}

/**
 An empty view that `FitContentsLayout` sizes to the size that Yoga must give the host. A
 geometry change sends that size to Yoga. `setStyleSize` commits on the main thread before this
 frame is drawn, so the host does not show at the old size first.
 */
@available(iOS 16.0, tvOS 16.0, macOS 13.0, *)
private struct FitContentsProbe: View {
  let props: HostViewProps

  var body: some View {
    Color.clear
      .allowsHitTesting(false)
      .accessibilityHidden(true)
      .onGeometryChange(for: CGSize.self, of: { $0.size }, action: { size in
        guard size.width.isFinite, size.height.isFinite else {
          return
        }
        let horizontal = props.fitContentsHorizontal || props.matchContentsHorizontal
        let vertical = props.fitContentsVertical || props.matchContentsVertical
        props.shadowNodeProxy.setStyleSize?(
          horizontal ? NSNumber(value: Float(size.width)) : nil,
          vertical ? NSNumber(value: Float(size.height)) : nil
        )
      })
  }
}

/**
 A ViewModifier that listens for view size changes and dispatches the `onLayoutContent` event
 */
private struct GeometryChangeModifier: ViewModifier {
  let props: HostViewProps

  private func dispatchOnLayoutContent(_ size: CGSize) {
    // `FitContentsProbe` sends the style size of a `fitContents` host.
    let fitsContents = !props.useViewportSizeMeasurement && (props.fitContentsHorizontal || props.fitContentsVertical)
    if !fitsContents && (props.matchContentsHorizontal || props.matchContentsVertical) {
      let styleWidth = props.matchContentsHorizontal ? NSNumber(value: Float(size.width)) : nil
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
      content.onGeometryChange(for: CGSize.self, of: { proxy in proxy.size }, action: {
        dispatchOnLayoutContent($0)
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
