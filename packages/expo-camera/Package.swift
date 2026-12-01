// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-camera`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-camera",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoCamera", targets: ["ExpoCamera"]),
    .library(name: "ExpoCameraBarcodeScanning", targets: ["ExpoCameraBarcodeScanning"]),
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders"),
    .package(url: "https://github.com/zxingify/zxingify-objc.git", revision: "510db5f6ed293bf2f9e1905d3b8268c502f3fb55"),
  ],
  targets: [
    .target(
      name: "ExpoCamera",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders")
      ],
      path: "ios",
      exclude: [
        "ExpoCamera.podspec",
        "ExpoCameraBarcodeScanning.podspec",
        "barcode-scanning",
        "Tests",
      ]
    ),
    .target(
      name: "ExpoCameraBarcodeScanning",
      dependencies: [
        "ExpoCamera",
        .product(name: "ZXingObjC", package: "zxingify-objc"),
      ],
      path: "ios/barcode-scanning"
    ),
  ],
  swiftLanguageModes: [.v5]
)
