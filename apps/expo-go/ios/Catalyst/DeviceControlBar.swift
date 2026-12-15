// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// The controls that float below the device: Reload, the developer menu and Screenshot in a
/// capsule, and Fold or Unfold beside it for a device that folds.
struct DeviceControlBar: View {
  @ObservedObject private var window = MacWindowController.shared
  @State private var didCopyScreenshot = false

  var body: some View {
    HStack(spacing: CGFloat(8).macPoints) {
      HStack(spacing: 0) {
        ControlBarButton(symbol: "arrow.clockwise", title: "Reload") {
          EXKernel.sharedInstance().reloadVisibleApp()
        }
        ControlBarButton(
          symbol: "wrench.and.screwdriver",
          title: window.showsDeveloperMenu ? "Hide Developer Menu" : "Show Developer Menu"
        ) {
          DevMenuManager.shared.toggleMenu()
        }
        ControlBarButton(
          symbol: didCopyScreenshot ? "checkmark" : "camera.viewfinder",
          title: didCopyScreenshot ? "Copied to the Clipboard" : "Copy Screenshot"
        ) {
          copyScreenshot()
        }
      }
      .padding(.horizontal, CGFloat(4).macPoints)
      .modifier(ControlBarBackground(shape: Capsule()))
      if let devicePreset = window.devicePreset, devicePreset.otherPosture != nil {
        ControlBarButton(
          symbol: devicePreset == .duoFolded ? "rectangle.portrait.split.2x1" : "rectangle.portrait",
          title: devicePreset == .duoFolded ? "Unfold" : "Fold"
        ) {
          window.toggleFold()
        }
        // The other posture can be too large for the display.
        .disabled(window.otherPosture == nil)
        .modifier(ControlBarBackground(shape: Circle()))
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  private func copyScreenshot() {
    guard window.copyScreenshot() else {
      return
    }
    didCopyScreenshot = true
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      didCopyScreenshot = false
    }
  }
}

private struct ControlBarButton: View {
  let symbol: String
  let title: String
  let action: () -> Void
  @State private var isHovered = false
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    Button(action: action) {
      Image(systemName: symbol)
        .font(.mac(14, weight: .medium))
        .foregroundColor(.primary)
        .opacity(isEnabled ? 1 : 0.35)
        .frame(width: MacWindowLayout.controlBarHeight, height: MacWindowLayout.controlBarHeight)
        .background(
          Circle()
            .fill(Color.primary.opacity(isHovered && isEnabled ? 0.1 : 0))
            .padding(CGFloat(4).macPoints)
        )
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .onHover { isHovered = $0 }
    .help(title)
    .accessibilityLabel(title)
  }
}

/// The glass of the toolbar buttons where the system has it, and a material with a hairline
/// before that.
private struct ControlBarBackground<Outline: Shape>: ViewModifier {
  let shape: Outline

  func body(content: Content) -> some View {
#if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      content.glassEffect(.regular, in: shape)
    } else {
      material(content)
    }
#else
    material(content)
#endif
  }

  private func material(_ content: Content) -> some View {
    content
      .background(.regularMaterial, in: shape)
      .overlay(shape.stroke(Color.primary.opacity(0.1), lineWidth: 1))
  }
}

extension MacWindowController {
  /// Copies a picture of the project to the clipboard, at the size of the device and without its
  /// frame. Returns whether a project was there to copy.
  @MainActor
  func copyScreenshot() -> Bool {
    guard isProjectInFront, let projectWindow else {
      return false
    }
    // The window clips the project to the corners of the display. A screenshot has the whole display.
    let layer = projectWindow.layer
    let cornerRadius = layer.cornerRadius
    let mask = layer.mask
    layer.cornerRadius = 0
    layer.mask = nil
    defer {
      layer.cornerRadius = cornerRadius
      layer.mask = mask
    }
    let bounds = projectWindow.bounds
    UIPasteboard.general.image = UIGraphicsImageRenderer(bounds: bounds).image { _ in
      projectWindow.drawHierarchy(in: bounds, afterScreenUpdates: true)
    }
    return true
  }
}
#endif
