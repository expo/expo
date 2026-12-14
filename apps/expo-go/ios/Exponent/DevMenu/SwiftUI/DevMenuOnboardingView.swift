// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

struct DevMenuContentBottomKey: PreferenceKey {
  static var defaultValue: CGFloat = 0

  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
    value = max(value, nextValue())
  }
}

struct DevMenuOnboardingView: View {
  let onFinish: () -> Void
  var onContentBottomChange: (CGFloat) -> Void = { _ in }
  @State private var isVisible = true

  var body: some View {
    Rectangle()
      .fill(.ultraThinMaterial)
      .ignoresSafeArea()
      .overlay(OnboardingOverlay(onFinish: onFinish, isVisible: $isVisible))
      .onPreferenceChange(DevMenuContentBottomKey.self) { bottom in
        if isVisible {
          onContentBottomChange(bottom)
        }
      }
      .offset(x: 0, y: isVisible ? 0.0 : 650.0)
      .animation(.easeInOut(duration: 0.5), value: isVisible)
  }
}

private struct OnboardingOverlay: View {
  let onFinish: () -> Void
  @Binding var isVisible: Bool

  var body: some View {
    ScrollView {
      VStack(spacing: 16) {
        Image("dev-tools")
          .resizable()
          .scaledToFit()
          .frame(height: 80)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 20)
          .background(Color.black)
          .cornerRadius(12)

        VStack(spacing: 12) {
          Text("This is the developer menu. It gives you access to useful tools in Expo Go.")
            .frame(maxWidth: .infinity, alignment: .leading)
            .font(.callout)

#if targetEnvironment(simulator)
          VStack(spacing: 4) {
            Text("You can open it at any time by pressing the blue button with the gear icon, or with the **⌃ + d** keyboard shortcut.")
              .frame(maxWidth: .infinity, alignment: .leading)
              .font(.callout)

            Text("(Connect Hardware Keyboard must be enabled on your simulator to use this shortcut, you can toggle it with **⌘ + shift + K**.)")
              .foregroundColor(.secondary)
              .frame(maxWidth: .infinity, alignment: .leading)
              .font(.footnote)
          }
#elseif targetEnvironment(macCatalyst)
          Text("You can open it at any time with the **⌘D** keyboard shortcut, or by clicking the blue button with the gear icon.")
            .frame(maxWidth: .infinity, alignment: .leading)
            .font(.callout)
#else
          Text("You can shake your device or long press anywhere on the screen with three fingers to get back to it at any time.")
            .foregroundColor(.primary)
            .frame(maxWidth: .infinity, alignment: .leading)
#endif
        }

        ContinueButton(onFinish: onFinish, isVisible: $isVisible)
      }
      .padding()
      .background(
        GeometryReader { proxy in
          Color.clear.preference(
            key: DevMenuContentBottomKey.self,
            value: proxy.frame(in: .named(DevMenuRootView.coordinateSpace)).maxY
          )
        }
      )
    }
  }
}

private struct ContinueButton: View {
  let onFinish: () -> Void
  @Binding var isVisible: Bool

  var body: some View {
    Button {
      withAnimation(.easeInOut(duration: 0.3)) {
        isVisible = false
      }
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
        onFinish()
      }
    }
    label: {
      Text("Continue")
        .font(.system(size: 16, weight: .semibold))
        .frame(maxWidth: .infinity)
        .frame(height: 32)
    }
    .buttonStyle(.borderedProminent)
  }
}
