// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-gl`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-gl",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoGL", targets: ["ExpoGL", "ExpoGLObjC", "ExpoGLCommon"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders")
  ],
  targets: [
    .target(
      name: "ExpoGL",
      dependencies: [
        "ExpoGLObjC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
      ],
      path: "ios/ExpoGL"
    ),
    .target(
      name: "ExpoGLObjC",
      dependencies: [
        "ExpoGLCommon",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
      ],
      path: "ios/ExpoGLObjC",
      publicHeadersPath: "include"
    ),
    // Shared with Android. Its code calls EXiOSLog, which ExpoGLObjC defines, so the two
    // resolve each other only when the app links.
    .target(
      name: "ExpoGLCommon",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders")
      ],
      path: "common",
      exclude: ["EXWebGLConstants.def", "EXWebGLMethods.def"],
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v5],
  cxxLanguageStandard: .cxx20
)
