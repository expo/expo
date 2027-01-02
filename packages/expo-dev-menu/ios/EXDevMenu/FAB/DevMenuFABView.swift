// Copyright 2015-present 650 Industries. All rights reserved.

#if !os(macOS) && !os(tvOS)

import Combine
import SwiftUI

enum FABConstants {
  static let iconSize: CGFloat = 44
  static let margin: CGFloat = 10
  static let verticalPadding: CGFloat = 0
  static let dragThreshold: CGFloat = 10
  static let momentumFactor: CGFloat = 0.35
  static let labelDismissDelay: TimeInterval = 10
  static let idleTimeout: UInt64 = 5_000_000_000
  static let imageSize: CGFloat = 26

  static let snapAnimation: Animation = .spring(
    response: 0.6,
    dampingFraction: 0.7,
    blendDuration: 0
  )
}

struct FABPillHeightKey: PreferenceKey {
  static let defaultValue: CGFloat = FABConstants.iconSize

  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
    value = nextValue()
  }
}

struct FabPill: View {
  @Binding var isPressed: Bool
  @Binding var isDragging: Bool
  @State private var showLabel = true
  @State private var isIdle = false
  @State private var idleTask: Task<Void, Never>?

  private var isInteracting: Bool {
    isPressed || isDragging
  }

  var body: some View {
    VStack(spacing: 8) {
      actionButton
        .scaleEffect(isPressed ? 0.9 : 1.0)
        .animation(.easeInOut(duration: 0.1), value: isPressed)
        .onChange(of: isInteracting) { interacting in
          if interacting {
            idleTask?.cancel()
            withAnimation {
              isIdle = false
            }
          } else {
            startIdleTimer()
          }
        }
        .onAppear {
          startIdleTimer()
        }

      if showLabel {
        Text("Tools")
          .font(.system(size: 11, weight: .medium))
          .foregroundStyle(.secondary)
          .fixedSize()
          .padding(.horizontal, 8)
          .padding(.vertical, 3)
          .background(.regularMaterial, in: Capsule())
          .transition(.opacity.combined(with: .scale(scale: 0.8)))
      }
    }
    .background(
      GeometryReader { proxy in
        Color.clear.preference(key: FABPillHeightKey.self, value: proxy.size.height)
      }
    )
    .saturation(isIdle ? 0 : 1)
    .opacity(isIdle ? 0.5 : 1)
    .animation(.easeInOut(duration: 0.3), value: isIdle)
    .task {
      // [Alan] This is poor practice but without it, the label is not included in the drag gesture
      // and remains in its original position.
      try? await Task.sleep(nanoseconds: UInt64(1_000_000_000 * FABConstants.labelDismissDelay))
      await MainActor.run {
        withAnimation(.easeOut(duration: 0.3)) {
          showLabel = false
        }
      }
    }
  }

  private func startIdleTimer() {
    idleTask?.cancel()
    idleTask = Task {
      try? await Task.sleep(nanoseconds: FABConstants.idleTimeout)
      guard !Task.isCancelled else { return }
      await MainActor.run {
        withAnimation {
          isIdle = true
        }
      }
    }
  }

  private var actionButton: some View {
    Image(systemName: "gearshape.fill")
      .resizable()
      .frame(width: FABConstants.imageSize, height: FABConstants.imageSize)
      .foregroundStyle(.white)
      .frame(width: FABConstants.iconSize, height: FABConstants.iconSize)
      .background(Color.blue, in: Circle())
      .background(
        Circle()
          .stroke(Color.blue.opacity(0.5), lineWidth: 4)
          .frame(width: FABConstants.iconSize + 4, height: FABConstants.iconSize + 4)
      )
      .shadow(color: .black.opacity(0.4), radius: 8, x: 0, y: 4)
  }
}

@MainActor
final class FABSafeAreaState: ObservableObject {
  @Published private(set) var insets: FABInsets

  init(insets: FABInsets = .zero) {
    self.insets = insets
  }

  func update(_ newInsets: FABInsets) {
    guard insets != newInsets else {
      return
    }
    insets = newInsets
  }
}

struct DevMenuFABView: View {
  @ObservedObject var safeAreaState: FABSafeAreaState
  let onOpenMenu: () -> Void
  let onFrameChange: (CGRect) -> Void

  private let fabSize = CGSize(width: 72, height: FABConstants.iconSize + 50)

  /// Centred in the touch frame, so its top moves as the label appears and dismisses.
  private var drawnFrame: CGRect {
    let ring = FABPlacement.ringOverhang
    let width = FABConstants.iconSize + ring * 2
    return CGRect(
      x: (fabSize.width - width) / 2,
      y: (fabSize.height - pillHeight) / 2 - ring,
      width: width,
      height: pillHeight + ring * 2
    )
  }

  private static let positionXKey = "DevMenuFAB.positionX"
  private static let positionYKey = "DevMenuFAB.positionY"
  private static let snappedEdgeKey = "DevMenuFAB.snappedEdge"
  private static let hasStoredPositionKey = "DevMenuFAB.hasStoredPosition"
  private static let normalizedXKey = "DevMenuFAB.normalizedX"
  private static let normalizedYKey = "DevMenuFAB.normalizedY"
  private static let hasNormalizedPositionKey = "DevMenuFAB.hasNormalizedPosition"

  private static func loadNormalizedPosition() -> CGPoint? {
    guard UserDefaults.standard.bool(forKey: hasNormalizedPositionKey) else { return nil }
    let x = UserDefaults.standard.double(forKey: normalizedXKey)
    let y = UserDefaults.standard.double(forKey: normalizedYKey)
    return CGPoint(x: x, y: y)
  }

  private static func loadLegacyPosition() -> CGPoint? {
    guard UserDefaults.standard.bool(forKey: hasStoredPositionKey) else { return nil }
    let x = UserDefaults.standard.double(forKey: positionXKey)
    let y = UserDefaults.standard.double(forKey: positionYKey)
    return CGPoint(x: x, y: y)
  }

  private static func loadStoredEdge() -> FABEdge? {
    guard let rawValue = UserDefaults.standard.string(forKey: snappedEdgeKey) else {
      return nil
    }
    return FABEdge(rawValue: rawValue)
  }

  private static func savePosition(_ position: CGPoint, edge: FABEdge, in ranges: FABPlacementRanges) {
    let normalized = FABPlacement.normalizedPosition(for: position, in: ranges)
    UserDefaults.standard.set(edge == .leading ? 0.0 : 1.0, forKey: normalizedXKey)
    UserDefaults.standard.set(normalized.y, forKey: normalizedYKey)
    UserDefaults.standard.set(edge.rawValue, forKey: snappedEdgeKey)
    UserDefaults.standard.set(true, forKey: hasNormalizedPositionKey)
  }

  @State private var position: CGPoint = .zero
  @State private var snappedEdge: FABEdge = .trailing
  @State private var normalizedPosition: CGPoint = CGPoint(x: 1, y: 0)
  @State private var latestBounds: CGSize = .zero
  @State private var isDragging = false
  @State private var isPressed = false
  @State private var dragStartPosition: CGPoint = .zero
  @State private var hasPlaced = false
  @State private var didPosition = false
  @State private var pillHeight: CGFloat = FABConstants.iconSize

  private let dragSpring: Animation = .spring(
    response: 0.25,
    dampingFraction: 0.85,
    blendDuration: 0
  )

  private var currentFrame: CGRect {
    CGRect(origin: position, size: fabSize)
  }

  var body: some View {
    GeometryReader { geometry in
      FabPill(isPressed: $isPressed, isDragging: $isDragging)
        .frame(width: fabSize.width, height: fabSize.height)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Open developer menu")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction {
          onOpenMenu()
        }
        .onPreferenceChange(FABPillHeightKey.self) { height in
          handlePillHeightChange(height, bounds: geometry.size)
        }
        .position(x: currentFrame.midX, y: currentFrame.midY)
        .gesture(dragGesture(bounds: geometry.size))
        .onAppear {
          latestBounds = geometry.size
          repositionForLayoutChange(bounds: geometry.size, safeArea: safeAreaState.insets)
        }
        .onChange(of: geometry.size) { newSize in
          latestBounds = newSize
          repositionForLayoutChange(bounds: newSize, safeArea: safeAreaState.insets)
        }
        .onChange(of: safeAreaState.insets) { newSafeArea in
          latestBounds = geometry.size
          repositionForLayoutChange(bounds: geometry.size, safeArea: newSafeArea)
        }
        .animation(didPosition ? (isDragging ? dragSpring : FABConstants.snapAnimation) : nil, value: position)
    }
    .ignoresSafeArea()
    // DevMenuFABWindow.hitTest uses unmirrored screen coordinates, so the layout must not flip under RTL.
    .environment(\.layoutDirection, .leftToRight)
  }

  private func handlePillHeightChange(_ height: CGFloat, bounds: CGSize) {
    pillHeight = height
    guard hasPlaced, !isDragging, bounds.width > 0, bounds.height > 0 else {
      return
    }
    let clamped = FABPlacement.clamp(
      position,
      bounds: bounds,
      safeArea: safeAreaState.insets,
      drawnFrame: drawnFrame,
      inset: FABConstants.margin
    )
    guard clamped != position else {
      return
    }
    var transaction = Transaction()
    transaction.disablesAnimations = true
    withTransaction(transaction) {
      position = clamped
    }
    onFrameChange(CGRect(origin: clamped, size: fabSize))
  }

  private func repositionForLayoutChange(bounds: CGSize, safeArea: FABInsets) {
    guard !isDragging, bounds.width > 0, bounds.height > 0 else {
      return
    }
    if !hasPlaced {
      placeInitially(bounds: bounds, safeArea: safeArea)
      return
    }
    let ranges = placementRanges(bounds: bounds, safeArea: safeArea)
    let normalized = CGPoint(x: snappedEdge == .leading ? 0 : 1, y: normalizedPosition.y)
    let newPos = FABPlacement.position(forNormalized: normalized, in: ranges)
    guard newPos != position else {
      return
    }
    position = newPos
    onFrameChange(CGRect(origin: newPos, size: fabSize))
  }

  private func dragGesture(bounds: CGSize) -> some Gesture {
    DragGesture(minimumDistance: 0)
      .onChanged { value in
        if !isPressed {
          isPressed = true
        }
        if !isDragging && value.translation.magnitude >= FABConstants.dragThreshold {
          isDragging = true
          isPressed = false
          dragStartPosition = position
        }
        if isDragging {
          let rawX = dragStartPosition.x + value.translation.width
          let rawY = dragStartPosition.y + value.translation.height

          position = CGPoint(x: rawX, y: rawY)
          onFrameChange(currentFrame)
        }
      }
      .onEnded { value in
        isPressed = false

        if !isDragging && value.translation.magnitude < FABConstants.dragThreshold {
          onOpenMenu()
        } else {
          let velocity = CGPoint(
            x: value.predictedEndLocation.x - value.location.x,
            y: value.predictedEndLocation.y - value.location.y
          )

          DispatchQueue.main.async {
            let liveBounds = latestBounds.width > 0 && latestBounds.height > 0 ? latestBounds : bounds
            let liveSafeArea = safeAreaState.insets
            let ranges = placementRanges(bounds: liveBounds, safeArea: liveSafeArea)
            let snapped = snapToEdge(
              from: position,
              velocity: velocity,
              bounds: liveBounds,
              safeArea: liveSafeArea
            )
            isDragging = false
            snappedEdge = snapped.edge
            position = snapped.position
            normalizedPosition = CGPoint(
              x: snapped.edge == .leading ? 0 : 1,
              y: FABPlacement.normalizedPosition(for: snapped.position, in: ranges).y
            )
            Self.savePosition(snapped.position, edge: snapped.edge, in: ranges)
            onFrameChange(CGRect(origin: snapped.position, size: fabSize))
          }
        }
      }
  }

  private func placeInitially(bounds: CGSize, safeArea: FABInsets) {
    guard bounds.width > 0, bounds.height > 0 else {
      return
    }
    let ranges = placementRanges(bounds: bounds, safeArea: safeArea)
    let initialPos: CGPoint
    if let normalized = Self.loadNormalizedPosition() {
      let edge = Self.loadStoredEdge() ?? (normalized.x < 0.5 ? .leading : .trailing)
      snappedEdge = edge
      normalizedPosition = CGPoint(x: edge == .leading ? 0 : 1, y: normalized.y)
      initialPos = FABPlacement.position(forNormalized: normalizedPosition, in: ranges)
    } else if let legacyPos = Self.loadLegacyPosition() {
      let edge = Self.loadStoredEdge() ?? ranges.nearestEdge(for: ranges.clamp(legacyPos).x)
      snappedEdge = edge
      initialPos = ranges.point(on: edge, y: legacyPos.y)
      normalizedPosition = CGPoint(
        x: edge == .leading ? 0 : 1,
        y: FABPlacement.normalizedPosition(for: initialPos, in: ranges).y
      )
      Self.savePosition(initialPos, edge: edge, in: ranges)
    } else {
      normalizedPosition = CGPoint(x: 1, y: 0)
      initialPos = defaultPosition(bounds: bounds, safeArea: safeArea)
      snappedEdge = .trailing
    }
    hasPlaced = true
    position = initialPos
    onFrameChange(CGRect(origin: initialPos, size: fabSize))
    DispatchQueue.main.async {
      didPosition = true
    }
  }

  private func placementRanges(
    bounds: CGSize,
    safeArea: FABInsets
  ) -> FABPlacementRanges {
    return FABPlacement.ranges(
      bounds: bounds,
      safeArea: safeArea,
      drawnFrame: drawnFrame,
      inset: FABConstants.margin
    )
  }

  private func defaultPosition(bounds: CGSize, safeArea: FABInsets) -> CGPoint {
    let ranges = placementRanges(bounds: bounds, safeArea: safeArea)
    return CGPoint(x: ranges.x.upperBound, y: ranges.y.lowerBound)
  }

  private func snapToEdge(
    from point: CGPoint,
    velocity: CGPoint,
    bounds: CGSize,
    safeArea: FABInsets
  ) -> (position: CGPoint, edge: FABEdge) {
    return FABPlacement.snapToEdge(
      from: point,
      velocity: velocity,
      momentumFactor: FABConstants.momentumFactor,
      bounds: bounds,
      safeArea: safeArea,
      drawnFrame: drawnFrame,
      inset: FABConstants.margin
    )
  }
}

private extension CGSize {
  var magnitude: CGFloat {
    sqrt(width * width + height * height)
  }
}

#endif
