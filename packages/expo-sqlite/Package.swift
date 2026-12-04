// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-sqlite`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.

let package = Package(
  name: "expo-sqlite",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoSQLite", targets: ["ExpoSQLite"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders")
  ],
  targets: [
    .target(
      name: "ExpoSQLite",
      dependencies: [
        "ExpoSQLiteC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
      ],
      path: "ios/ExpoSQLite"
    ),
    .target(
      name: "ExpoSQLiteC",
      path: "ios/ExpoSQLiteC"
    ),
  ],
  swiftLanguageModes: [.v5]
)
