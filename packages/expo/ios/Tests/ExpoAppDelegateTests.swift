// Copyright 2025-present 650 Industries. All rights reserved.

import React
import Testing
@testable import Expo

@Suite(.serialized)
@MainActor
struct ExpoAppDelegateTests {
  @Test
  func `extends UIResponder`() {
    // Assert that `ExpoAppDelegate` extends from `UIResponder` so it doesn't regress again in the future.
    // Otherwise, the `AppDelegate` would lose its responder behavior such as being able to handle touches and key presses.
    #expect(ExpoAppDelegate.self is UIResponder.Type)
  }

#if os(iOS) || os(tvOS)
  @Test
  func `starts React Native once when no scene connects after the launch`() async throws {
    let appDelegate = FactoryProvidingAppDelegate()
    _ = appDelegate.application(UIApplication.shared, didFinishLaunchingWithOptions: nil)
    #expect(appDelegate.factory.startedWindows.isEmpty)

    try await Task.sleep(nanoseconds: 1_500_000_000)

    #expect(appDelegate.factory.startedWindows.count == 1)
    #expect(appDelegate.window != nil)
    #expect(appDelegate.factory.startedWindows.first === appDelegate.window)
  }

  @Test
  func `leaves React Native alone when a scene started it`() async throws {
    let appDelegate = FactoryProvidingAppDelegate()
    _ = appDelegate.application(UIApplication.shared, didFinishLaunchingWithOptions: nil)
    let sceneWindow = UIWindow()
    appDelegate.window = sceneWindow

    try await Task.sleep(nanoseconds: 1_500_000_000)

    #expect(appDelegate.factory.startedWindows.isEmpty)
    #expect(appDelegate.window === sceneWindow)
  }
#endif
}

#if os(iOS) || os(tvOS)

private final class FactoryProvidingAppDelegate: ExpoAppDelegate,
  @preconcurrency ExpoReactNativeFactoryProvider {
  var window: UIWindow?
  let reactNativeDelegate = ExpoReactNativeFactoryDelegate()
  lazy var factory = StartRecordingFactory(delegate: reactNativeDelegate)

  var reactNativeFactory: RCTReactNativeFactory? {
    return factory
  }
}

/// Records the windows React Native was started in instead of starting it.
private final class StartRecordingFactory: ExpoReactNativeFactory {
  var startedWindows: [UIWindow] = []

  override func startReactNative(
    withModuleName moduleName: String,
    in window: UIWindow?,
    initialProperties: [AnyHashable: Any]?,
    launchOptions: [AnyHashable: Any]?
  ) {
    if let window {
      startedWindows.append(window)
    }
  }
}

#endif
