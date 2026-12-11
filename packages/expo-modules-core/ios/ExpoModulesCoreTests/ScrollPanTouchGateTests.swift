// Copyright 2026-present 650 Industries. All rights reserved.

#if os(iOS)

import Testing
import UIKit

@testable import ExpoModulesCore

private final class FakeHostingView: UIView {}

private final class FakeSwiftUIRecognizer: UIGestureRecognizer {
  private let fakeState: UIGestureRecognizer.State

  init(state: UIGestureRecognizer.State) {
    fakeState = state
    super.init(target: nil, action: nil)
  }

  override var state: UIGestureRecognizer.State {
    get { fakeState }
    set {}
  }
}

@Suite("ScrollPanTouchGate")
@MainActor
struct ScrollPanTouchGateTests {
  private let isFakeHostingView: @MainActor (UIView) -> Bool = { $0 is FakeHostingView }

  /**
   A scroll view with a hosting view inside it, and SwiftUI's view with the recognizers under the host.
   */
  private func makeHierarchy() -> (scrollView: UIScrollView, hostingView: UIView, swiftUIView: UIView) {
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 100, height: 100))
    let scrollView = UIScrollView()
    let content = UIView()
    let hostingView = FakeHostingView()
    let swiftUIView = UIView()
    window.addSubview(scrollView)
    scrollView.addSubview(content)
    content.addSubview(hostingView)
    hostingView.addSubview(swiftUIView)
    return (scrollView, hostingView, swiftUIView)
  }

  // MARK: - Finding the views and recognizers involved

  @Test
  func `finds the hosting view above a view`() {
    let hierarchy = makeHierarchy()

    let found = ScrollPanTouchGate.hostingView(containing: hierarchy.swiftUIView, isHostingView: isFakeHostingView)

    #expect(found === hierarchy.hostingView)
  }

  @Test
  func `finds no hosting view above a view outside one`() {
    let hierarchy = makeHierarchy()

    let found = ScrollPanTouchGate.hostingView(containing: hierarchy.scrollView, isHostingView: isFakeHostingView)

    #expect(found == nil)
  }

  @Test
  func `matches only a scroll view's own pan`() {
    let scrollView = UIScrollView()
    let otherPan = UIPanGestureRecognizer()
    scrollView.addGestureRecognizer(otherPan)
    let viewPan = UIPanGestureRecognizer()
    UIView().addGestureRecognizer(viewPan)

    #expect(ScrollPanTouchGate.isScrollViewPan(scrollView.panGestureRecognizer))
    #expect(!ScrollPanTouchGate.isScrollViewPan(otherPan))
    #expect(!ScrollPanTouchGate.isScrollViewPan(viewPan))
  }

  @Test
  func `cancels a recognizer that has begun inside a hosting view under the scroll view`() {
    let hierarchy = makeHierarchy()
    let began = FakeSwiftUIRecognizer(state: .began)
    let changed = FakeSwiftUIRecognizer(state: .changed)
    hierarchy.swiftUIView.addGestureRecognizer(began)
    hierarchy.swiftUIView.addGestureRecognizer(changed)

    let found = ScrollPanTouchGate.recognizersToCancel(
      among: [began, changed, hierarchy.scrollView.panGestureRecognizer],
      when: hierarchy.scrollView.panGestureRecognizer,
      isHostingView: isFakeHostingView
    )

    #expect(found.count == 2)
    #expect(found.contains { $0 === began })
    #expect(found.contains { $0 === changed })
  }

  @Test
  func `leaves a recognizer that has not begun to UIKit`() {
    let hierarchy = makeHierarchy()
    let possible = FakeSwiftUIRecognizer(state: .possible)
    hierarchy.swiftUIView.addGestureRecognizer(possible)

    let found = ScrollPanTouchGate.recognizersToCancel(
      among: [possible],
      when: hierarchy.scrollView.panGestureRecognizer,
      isHostingView: isFakeHostingView
    )

    #expect(found.isEmpty)
  }

  @Test
  func `leaves a recognizer outside a hosting view alone`() {
    let hierarchy = makeHierarchy()
    let outside = FakeSwiftUIRecognizer(state: .changed)
    hierarchy.scrollView.subviews[0].addGestureRecognizer(outside)

    let found = ScrollPanTouchGate.recognizersToCancel(
      among: [outside],
      when: hierarchy.scrollView.panGestureRecognizer,
      isHostingView: isFakeHostingView
    )

    #expect(found.isEmpty)
  }

  @Test
  func `leaves a hosting view outside the scrolling view alone`() {
    let hierarchy = makeHierarchy()
    let otherScrollView = UIScrollView()
    let recognizer = FakeSwiftUIRecognizer(state: .changed)
    hierarchy.swiftUIView.addGestureRecognizer(recognizer)

    let found = ScrollPanTouchGate.recognizersToCancel(
      among: [recognizer],
      when: otherScrollView.panGestureRecognizer,
      isHostingView: isFakeHostingView
    )

    #expect(found.isEmpty)
  }

  @Test
  func `leaves a nested scroll view's pan to UIKit`() {
    let hierarchy = makeHierarchy()
    let nested = UIScrollView()
    hierarchy.swiftUIView.addSubview(nested)
    let nestedPan = FakeSwiftUIRecognizer(state: .changed)
    nested.addGestureRecognizer(nestedPan)

    let found = ScrollPanTouchGate.recognizersToCancel(
      among: [nestedPan],
      when: hierarchy.scrollView.panGestureRecognizer,
      isHostingView: isFakeHostingView
    )

    #expect(found.isEmpty)
  }

  // MARK: - Staying out of the way

  @Test
  func `never delays or cancels touches`() {
    let gate = ScrollPanTouchGate()

    #expect(!gate.delaysTouchesBegan)
    #expect(!gate.delaysTouchesEnded)
    #expect(!gate.cancelsTouchesInView)
  }

  @Test
  func `installs one gate per window`() {
    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 100, height: 100))
    ScrollPanTouchGate.install(in: window)
    ScrollPanTouchGate.install(in: window)

    let gates = window.gestureRecognizers?.filter { $0 is ScrollPanTouchGate } ?? []
    #expect(gates.count == 1)
  }
}
#endif
