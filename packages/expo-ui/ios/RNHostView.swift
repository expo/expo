// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore
#if canImport(ExpoUIObjC)
import ExpoUIObjC
#endif

internal final class RNHostViewProps: ExpoSwiftUI.ViewProps {
  @Field var matchContentsHorizontal: Bool = false
  @Field var matchContentsVertical: Bool = false
  /**
   Adds LeafNode and MeasurableYogaNode trait in Shadow node
   */
  @Field var expoInternalSizeFromChildren: Bool = false
  /**
   Read by `ExpoViewShadowNode` in C++ to measure the children within the space Yoga gives the `Host`.
   */
  @Field var expoInternalBoundedByHost: Bool = false
  /**
   Whether this view owns its subtree's touches and is the origin its content is measured from. Set
   by the JavaScript side for content presented in its own view controller — see `RNHostView.tsx`,
   which reads it from the sheet or popover presenting the content.

   Also read by `ExpoViewShadowNode` in C++, which turns it into the `RootNodeKind` trait so
   `measure()` stops its ancestor walk here.
   */
  @Field var layoutRoot: Bool = false
}

// Touches and `measure()` must agree on a coordinate space. Which space depends on where the
// content sits:
//  Normal tree:
//    The surface root above us already dispatches, in surface coordinates. We attach
//    nothing and publish a content origin, so `measure()` matches those touches.
//  Sheet, popover:  
//    Presented in its own view controller, so nothing above dispatches and the
//    content would get no touches at all. We attach our own handler, and
//   `layoutRoot` measures from this view — the space those touches arrive in.
//
// Attaching a handler in the normal tree would give the subtree two streams in two spaces: UIKit
// delivers a touch to the hit view and every ancestor, and the root's cannot be suppressed from
// below, so presses would cancel on any movement.
struct RNHostView: ExpoSwiftUI.View {

  @ObservedObject var props: RNHostViewProps
  @StateObject private var touchHandler = RNHostTouchHandler()
  @State private var lastReportedSize = ReportedSize()

  var body: some View {
    hostedContent
      .modifier(
        PublishContentOriginModifier(
          shadowNodeProxy: props.shadowNodeProxy,
          isEnabled: !props.layoutRoot
        )
      )
      .onAppear {
        updateTouchHandler()
      }
      .onChange(of: props.children?.first?.childIdentity) { _ in
        updateTouchHandler()
      }
      .onDisappear {
        touchHandler.detach()
      }
  }

  // Follows the current child, which Fabric can replace or remount while this view stays.
  private func updateTouchHandler() {
    if props.layoutRoot, let view = firstChildUIView {
      touchHandler.attach(to: view)
    } else {
      touchHandler.detach()
    }
  }

  @ViewBuilder
  private var hostedContent: some View {
    if matchesContents, let childUIView = firstChildUIView {
      ApplySizeFromYogaNode(
        childUIView: childUIView,
        horizontal: props.matchContentsHorizontal,
        vertical: props.matchContentsVertical,
        shadowNodeProxy: props.shadowNodeProxy
      ) {
        Children()
      }
    } else if matchesContents {
      // No hosted UIView (a pure SwiftUI child, e.g. Text/Image). Render it at its
      // natural size instead of falling into the fill branch below, which would
      // stretch a self-sizing SwiftUI view to fill its container.
      Children()
    } else if props.children?.isEmpty ?? true {
      // Nothing is mounted yet (e.g. a hosted RN `Modal` renders null until `visible` is true).
      // Render nothing instead of an empty fill frame, which would take up space in the
      // surrounding SwiftUI container - e.g. a spurious empty row in a `Form`'s `Section`.
      EmptyView()
    } else {
      // Reports every size SwiftUI lays the content out at, including each frame of an animated
      // resize, which `onGeometryChange` would report once at its destination. The reader sits
      // in a background so it takes no part in the layout: as the container it would give an
      // axis with no proposal, e.g. the height in a vertical `ScrollView`, its own 10 pt default.
      Children()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(
          GeometryReader { geometry in
            Color.clear.modifier(
              AnimatedSizeReporter(
                size: geometry.size,
                shadowNodeProxy: props.shadowNodeProxy,
                lastReported: lastReportedSize
              )
            )
          }
        )
    }
  }

  private var matchesContents: Bool {
    props.matchContentsHorizontal || props.matchContentsVertical
  }

  private var firstChildUIView: UIView? {
    props.children?.first?.uiView
  }
}

// Publishes where SwiftUI placed this view inside its `Host`, so `measure()` reports the position
// the hosted content actually occupies.
private struct PublishContentOriginModifier: ViewModifier {
  let shadowNodeProxy: ExpoSwiftUI.ShadowNodeProxy
  let isEnabled: Bool
  @Environment(\.expoHostingView) private var hostingView

  func body(content: Content) -> some View {
    if isEnabled {
      content
        .onGeometryChange(for: CGPoint?.self) { proxy in
          originInHost(proxy)
        } action: { origin in
          if let origin {
            shadowNodeProxy.setContentOrigin?(origin)
          }
        }
        .onDisappear {
          shadowNodeProxy.clearContentOrigin?()
        }
    } else {
      content
    }
  }

  // Relative to the `Host`'s UIKit view, which Yoga laid out, so a safe-area inset is included.
  private func originInHost(_ proxy: GeometryProxy) -> CGPoint? {
    #if os(macOS)
    return proxy.frame(in: .named(expoHostCoordinateSpace)).origin
    #else
    guard let hostView = hostingView?.view, let window = hostView.window else {
      return nil
    }
    return hostView.convert(proxy.frame(in: .global).origin, from: window)
    #endif
  }
}

// Tracks the `RCTSurfaceTouchHandler` attached to a hosted RN view so it can be detached when the
// `RNHostView` disappears, instead of leaking onto the recycled component view.
private final class RNHostTouchHandler: ObservableObject {
  private weak var touchHandler: UIGestureRecognizer?
  private weak var attachedView: UIView?

  func attach(to view: UIView) {
    if attachedView === view, touchHandler != nil {
      return
    }
    detach()
    touchHandler = ExpoUITouchHandlerHelper.createAndAttachTouchHandler(for: view)
    attachedView = view
  }

  func detach() {
    if let touchHandler, let attachedView {
      ExpoUITouchHandlerHelper.detachTouchHandler(touchHandler, from: attachedView)
    }
    touchHandler = nil
    attachedView = nil
  }

  deinit {
    detach()
  }
}

// Sets SwiftUI view size from Yoga node size on the matched axes
// Listens to Yoga node size changes and updates the SwiftUI view size
// An axis that is not matched fills the parent and reports its size to the Yoga node instead
private struct ApplySizeFromYogaNode<Content: SwiftUI.View>: SwiftUI.View {
  @StateObject private var observer: Observer
  let childUIView: UIView
  let horizontal: Bool
  let vertical: Bool
  let shadowNodeProxy: ExpoSwiftUI.ShadowNodeProxy
  let content: Content

  init(
    childUIView: UIView,
    horizontal: Bool,
    vertical: Bool,
    shadowNodeProxy: ExpoSwiftUI.ShadowNodeProxy,
    @ViewBuilder content: () -> Content
  ) {
    _observer = StateObject(wrappedValue: Observer(view: childUIView))
    self.childUIView = childUIView
    self.horizontal = horizontal
    self.vertical = vertical
    self.shadowNodeProxy = shadowNodeProxy
    self.content = content()
  }

  var body: some SwiftUI.View {
    sizedContent
      .onChange(of: childUIView) { newView in
        observer.observe(newView)
      }
  }

  @ViewBuilder
  private var sizedContent: some SwiftUI.View {
    if horizontal && vertical {
      content
        .frame(width: observer.size.width, height: observer.size.height)
    } else {
      content
        .frame(
          width: horizontal ? observer.size.width : nil,
          height: vertical ? observer.size.height : nil
        )
        .frame(
          maxWidth: horizontal ? nil : .infinity,
          maxHeight: vertical ? nil : .infinity
        )
        .modifier(
          ReportSizeToYogaNodeModifier(
            shadowNodeProxy: shadowNodeProxy,
            reportWidth: !horizontal,
            reportHeight: !vertical
          )
        )
    }
  }

  @MainActor
  fileprivate class Observer: ObservableObject {
    @Published var size: CGSize
    private var kvoToken: NSKeyValueObservation?

    init(view: UIView) {
      self.size = view.bounds.size
      observe(view)
    }

    func observe(_ view: UIView) {
      kvoToken?.invalidate()
      size = view.bounds.size
      kvoToken = view.observe(\.bounds) { [weak self] view, _ in
        MainActor.assumeIsolated {
          self?.size = view.bounds.size
        }
      }
    }

    deinit {
      kvoToken?.invalidate()
    }
  }
}

// Sets Yoga node size from SwiftUI view size
// Listens to SwiftUI view size changes and updates the Yoga node size
private struct ReportSizeToYogaNodeModifier: ViewModifier {
  let shadowNodeProxy: ExpoSwiftUI.ShadowNodeProxy
  var reportWidth = true
  var reportHeight = true

  private func handleSizeChange(_ size: CGSize) {
    shadowNodeProxy.setViewSize?(
      CGSize(width: reportWidth ? size.width : .nan, height: reportHeight ? size.height : .nan)
    )
  }

  func body(content: Content) -> some View {
    if #available(iOS 16.0, tvOS 16.0, macOS 13.0, *) {
      content.onGeometryChange(for: CGSize.self, of: { proxy in proxy.size }) { size in
        handleSizeChange(size)
      }
    } else {
      content.overlay {
        GeometryReader { geometry in
          Color.clear
            .hidden()
            .onAppear {
              handleSizeChange(geometry.size)
            }
            .onChange(of: geometry.size) { handleSizeChange($0) }
        }
      }
    }
  }
}

// Sets Yoga node size from every size SwiftUI lays the hosted content out at
// SwiftUI drives `animatableData` through each interpolated size of an animated resize, not only
// its destination, so the hosted React Native tree follows the animation
private struct AnimatedSizeReporter: ViewModifier, Animatable {
  var size: CGSize
  let shadowNodeProxy: ExpoSwiftUI.ShadowNodeProxy
  let lastReported: ReportedSize

  var animatableData: CGSize.AnimatableData {
    get { size.animatableData }
    set { size.animatableData = newValue }
  }

  // Do not report from the `animatableData` setter. SwiftUI calls it while its graph updates, and
  // `setViewSize` can mount React Native views at once. A mounted view that resizes a nested `Host`
  // then sets a value inside that update, and AttributeGraph aborts the app. Each interpolated size
  // evaluates this body again, so `onChange` reports it after the update.
  func body(content: Content) -> some View {
    content
      .onAppear { report(size) }
      .onChange(of: size) { newValue in report(newValue) }
  }

  // Both paths repeat a size they already sent; Yoga only needs to hear each size once.
  private func report(_ size: CGSize) {
    if lastReported.value == size {
      return
    }
    lastReported.value = size
    shadowNodeProxy.setViewSize?(size)
  }
}

// The size last sent to Yoga for an `RNHostView`, shared by every copy of its reporter.
private final class ReportedSize {
  var value: CGSize?
}
