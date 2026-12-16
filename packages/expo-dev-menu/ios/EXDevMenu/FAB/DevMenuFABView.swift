// Copyright 2015-present 650 Industries. All rights reserved.

#if !os(macOS) && !os(tvOS)

import SwiftUI
import ExpoModulesCore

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

struct DevMenuFABView: View {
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

  private static func savePosition(_ position: CGPoint, in ranges: FABPlacementRanges) {
    let normalized = FABPlacement.normalizedPosition(for: position, in: ranges)
    UserDefaults.standard.set(normalized.x, forKey: normalizedXKey)
    UserDefaults.standard.set(normalized.y, forKey: normalizedYKey)
    UserDefaults.standard.set(true, forKey: hasNormalizedPositionKey)
  }

  @State private var position: CGPoint = .zero
  @State private var normalizedPosition: CGPoint = CGPoint(x: 1, y: 0)
  @State private var isDragging = false
  @State private var isPressed = false
  @State private var dragStartPosition: CGPoint = .zero
  @State private var didPosition = false
  @State private var pillHeight: CGFloat = FABConstants.iconSize

  // Get safe area from window since .ignoresSafeArea() may zero out geometry values
  private var windowSafeArea: UIEdgeInsets {
    return SceneGeometry.keyWindow()?.safeAreaInsets ?? .zero
  }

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
      // Use window safe area - geometry values may be incorrect initially or due to .ignoresSafeArea()
      let safeArea = EdgeInsets(
        top: windowSafeArea.top,
        leading: windowSafeArea.left,
        bottom: windowSafeArea.bottom,
        trailing: windowSafeArea.right
      )

      FabPill(isPressed: $isPressed, isDragging: $isDragging)
        .frame(width: fabSize.width, height: fabSize.height)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Open developer menu")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction {
          onOpenMenu()
        }
        .onPreferenceChange(FABPillHeightKey.self) { height in
          pillHeight = height
          let ranges = placementRanges(bounds: geometry.size, safeArea: safeArea)
          let clamped = CGPoint(
            x: position.x.clamped(to: ranges.x),
            y: position.y.clamped(to: ranges.y)
          )
          guard clamped != position else { return }
          var transaction = Transaction()
          transaction.disablesAnimations = true
          withTransaction(transaction) {
            position = clamped
          }
          onFrameChange(CGRect(origin: clamped, size: fabSize))
        }
        .position(x: currentFrame.midX, y: currentFrame.midY)
        .gesture(dragGesture(bounds: geometry.size, safeArea: safeArea))
        .onAppear {
          placeInitially(bounds: geometry.size, safeArea: safeArea)
        }
        .onChange(of: geometry.size) { newSize in
          let newRanges = placementRanges(bounds: newSize, safeArea: safeArea)
          let normalized = Self.loadNormalizedPosition() ?? normalizedPosition
          let newPos = FABPlacement.position(forNormalized: normalized, in: newRanges)
          position = newPos
          onFrameChange(CGRect(origin: newPos, size: fabSize))
        }
        .animation(didPosition ? (isDragging ? dragSpring : FABConstants.snapAnimation) : nil, value: position)
    }
    .ignoresSafeArea()
    // DevMenuFABWindow.hitTest uses unmirrored screen coordinates, so the layout must not flip under RTL.
    .environment(\.layoutDirection, .leftToRight)
  }

  private func dragGesture(bounds: CGSize, safeArea: EdgeInsets) -> some Gesture {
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

          let ranges = placementRanges(bounds: bounds, safeArea: safeArea)
          let newPos = snapToEdge(
            from: position,
            velocity: velocity,
            bounds: bounds,
            safeArea: safeArea
          )

          DispatchQueue.main.async {
            isDragging = false
            position = newPos
            normalizedPosition = FABPlacement.normalizedPosition(for: newPos, in: ranges)
            Self.savePosition(newPos, in: ranges)
            onFrameChange(CGRect(origin: newPos, size: fabSize))
          }
        }
      }
  }

  private func placeInitially(bounds: CGSize, safeArea: EdgeInsets) {
    let ranges = placementRanges(bounds: bounds, safeArea: safeArea)
    let initialPos: CGPoint
    if let normalized = Self.loadNormalizedPosition() {
      normalizedPosition = normalized
      initialPos = FABPlacement.position(forNormalized: normalized, in: ranges)
    } else if let legacyPos = Self.loadLegacyPosition() {
      initialPos = snapToEdge(from: legacyPos, velocity: .zero, bounds: bounds, safeArea: safeArea)
      normalizedPosition = FABPlacement.normalizedPosition(for: initialPos, in: ranges)
      Self.savePosition(initialPos, in: ranges)
    } else {
      normalizedPosition = CGPoint(x: 1, y: 0)
      initialPos = defaultPosition(bounds: bounds, safeArea: safeArea)
    }
    position = initialPos
    onFrameChange(CGRect(origin: initialPos, size: fabSize))
    DispatchQueue.main.async {
      didPosition = true
    }
  }

  private func placementRanges(
    bounds: CGSize,
    safeArea: EdgeInsets
  ) -> FABPlacementRanges {
    return FABPlacement.ranges(
      bounds: bounds,
      safeArea: FABInsets(
        top: safeArea.top,
        leading: safeArea.leading,
        bottom: safeArea.bottom,
        trailing: safeArea.trailing
      ),
      drawnFrame: drawnFrame,
      inset: FABConstants.margin
    )
  }

  private func defaultPosition(bounds: CGSize, safeArea: EdgeInsets) -> CGPoint {
    let ranges = placementRanges(bounds: bounds, safeArea: safeArea)
    return CGPoint(x: ranges.x.upperBound, y: ranges.y.lowerBound)
  }

  private func snapToEdge(
    from point: CGPoint,
    velocity: CGPoint,
    bounds: CGSize,
    safeArea: EdgeInsets
  ) -> CGPoint {
    let momentumX = velocity.x * FABConstants.momentumFactor
    let momentumY = velocity.y * FABConstants.momentumFactor
    let ranges = placementRanges(bounds: bounds, safeArea: safeArea)

    let estimatedCenterX = point.x + self.fabSize.width / 2 + momentumX
    let targetX = estimatedCenterX < bounds.width / 2 ? ranges.x.lowerBound : ranges.x.upperBound
    let targetY = (point.y + momentumY).clamped(to: ranges.y)

    return CGPoint(x: targetX, y: targetY)
  }
}

private extension CGSize {
  var magnitude: CGFloat {
    sqrt(width * width + height * height)
  }
}

private extension Comparable {
  func clamped(to range: ClosedRange<Self>) -> Self {
    min(max(self, range.lowerBound), range.upperBound)
  }
}

#endif
