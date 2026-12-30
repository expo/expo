// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-updates`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-updates",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "EXUpdates", targets: ["EXUpdates", "EXUpdatesObjC"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders"),
    .package(path: "../EXUpdatesInterfaceHeaders"),
    .package(path: "../ExpoObserveInterfaceHeaders"),
    .package(path: "../EASClientHeaders"),
    .package(path: "../EXManifestsHeaders"),
    .package(path: "../ExpoStructuredHeadersHeaders"),
    .package(path: "../ExpoUpdatesSettings"),
    .package(url: "https://github.com/ashleymills/Reachability.swift", from: "5.2.4")
  ],
  targets: [
    .target(
      name: "EXUpdates",
      dependencies: [
        "EXUpdatesObjC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
        .product(name: "EXUpdatesInterfaceHeaders", package: "EXUpdatesInterfaceHeaders"),
        .product(name: "ExpoObserveInterfaceHeaders", package: "ExpoObserveInterfaceHeaders"),
        .product(name: "EASClientHeaders", package: "EASClientHeaders"),
        .product(name: "EXManifestsHeaders", package: "EXManifestsHeaders"),
        .product(name: "ExpoStructuredHeadersHeaders", package: "ExpoStructuredHeadersHeaders"),
        .product(name: "ExpoUpdatesSettings", package: "ExpoUpdatesSettings"),
        .product(name: "Reachability", package: "Reachability.swift")
      ],
      path: "ios/EXUpdates",
      // CocoaPods only: EXUpdates.h is its umbrella header, and EXUpdates.podspec writes BSPatch/.
      exclude: ["EXUpdates.h", "BSPatch", "ASN1Decoder/README.md"],
      resources: [.copy("../PrivacyInfo.xcprivacy")]
    ),
    .target(
      name: "EXUpdatesObjC",
      dependencies: [
        "EXUpdatesBSPatchVendor",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders")
      ],
      path: "ios/EXUpdatesObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "EXUpdatesBSPatchVendor",
      path: "vendor/bspatch",
      sources: ["bspatch.c"],
      // vendor/bspatch has no include folder; EXUpdatesBSPatch.m declares the one function it calls.
      publicHeadersPath: ".",
      linkerSettings: [.linkedLibrary("bz2")]
    )
  ],
  swiftLanguageModes: [.v5]
)
