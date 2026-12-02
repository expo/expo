// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/@expo/log-box`. Relative package paths
// such as `../../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
//
// The ObjC target (an RCTRedBox +load swizzle) depends on the Swift target for
// ExpoLogBoxScreenProvider. The Swift sources don't reference the ObjC, so there is no cycle.
let package = Package(
  name: "expo-log-box",
  platforms: [
    .iOS("16.4"),
    .tvOS("16.4"),
    .macOS("13.4"),
  ],
  products: [
    .library(name: "ExpoLogBox", targets: ["ExpoLogBox", "ExpoLogBoxObjC"])
  ],
  dependencies: [
    .package(path: "../../ExpoModulesCoreHeaders"),
    .package(path: "../../ExpoLogBoxSettings"),
  ],
  targets: [
    .target(
      name: "ExpoLogBox",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "ExpoLogBoxSettings", package: "ExpoLogBoxSettings"),
      ],
      path: "ios/ExpoLogBox"
    ),
    .target(
      name: "ExpoLogBoxObjC",
      dependencies: [
        "ExpoLogBox",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "ExpoLogBoxSettings", package: "ExpoLogBoxSettings"),
      ],
      path: "ios/ExpoLogBoxObjC",
      // No public headers (an RCTRedBox +load swizzle) — point at an empty dir so
      // SwiftPM doesn't reject the default "include" path that doesn't exist.
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v5]
)
