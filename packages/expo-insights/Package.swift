// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-insights`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-insights",
  platforms: [
    .iOS("16.4"),
    .tvOS("16.4")
  ],
  products: [
    .library(name: "ExpoInsights", targets: ["ExpoInsights", "ExpoInsightsObjC"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders"),
    .package(path: "../EASClientHeaders")
  ],
  targets: [
    .target(
      name: "ExpoInsights",
      dependencies: [
        "ExpoInsightsObjC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "EASClientHeaders", package: "EASClientHeaders")
      ],
      path: "ios",
      exclude: ["ExpoInsights.podspec", "ExpoInsightsObjC"]
    ),
    .target(
      name: "ExpoInsightsObjC",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders")
      ],
      path: "ios/ExpoInsightsObjC",
      publicHeadersPath: "include"
    )
  ],
  swiftLanguageModes: [.v5],
  cxxLanguageStandard: .cxx20
)
