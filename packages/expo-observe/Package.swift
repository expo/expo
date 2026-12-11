// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-observe`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-observe",
  platforms: [
    .iOS("16.4"),
    .tvOS("16.4"),
  ],
  products: [
    .library(name: "ExpoObserve", targets: ["ExpoObserve", "ExpoObserveObjC"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders"),
    .package(path: "../EASClientHeaders"),
    .package(path: "../EXUpdatesInterfaceHeaders"),
    .package(path: "../ExpoObserveInterfaceHeaders"),
    .package(path: "../ExpoObserveSettings"),
  ],
  targets: [
    .target(
      name: "ExpoObserve",
      dependencies: [
        "ExpoObserveObjC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "EASClientHeaders", package: "EASClientHeaders"),
        .product(name: "EXUpdatesInterfaceHeaders", package: "EXUpdatesInterfaceHeaders"),
        .product(name: "ExpoObserveInterfaceHeaders", package: "ExpoObserveInterfaceHeaders"),
      ],
      path: "ios/ExpoObserve",
      resources: [.copy("PrivacyInfo.xcprivacy")]
    ),
    .target(
      name: "ExpoObserveObjC",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "ExpoObserveSettings", package: "ExpoObserveSettings"),
      ],
      path: "ios/ExpoObserveObjC",
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v6],
  // EXReactMarker.mm includes React Native's C++ headers, which CocoaPods compiles as C++20.
  cxxLanguageStandard: .cxx20
)
