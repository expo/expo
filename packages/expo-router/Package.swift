// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-router`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-router",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoRouter", targets: ["ExpoRouter"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders"),
    .package(path: "../RNScreensHeaders"),
  ],
  targets: [
    .target(
      name: "ExpoRouter",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "RNScreensHeaders", package: "RNScreensHeaders"),
      ],
      path: "ios",
      exclude: ["ExpoRouter.podspec", "Tests"]
    )
  ],
  swiftLanguageModes: [.v5]
)
