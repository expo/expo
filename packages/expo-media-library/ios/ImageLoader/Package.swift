// swift-tools-version: 6.0
import PackageDescription

// React Native's SwiftPM autolinking builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/libs/ExpoMediaLibraryImageLoader`. The relative package
// paths below resolve against that symlink, not against this directory.
let package = Package(
  name: "ExpoMediaLibraryImageLoader",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoMediaLibraryImageLoader", targets: ["ExpoMediaLibraryImageLoader"])
  ],
  dependencies: [
    .package(name: "ReactNative", path: "../../../../xcframeworks"),
    .package(name: "React-GeneratedCode", path: "../../../ios"),
  ],
  targets: [
    .target(
      name: "ExpoMediaLibraryImageLoader",
      dependencies: [
        .product(name: "ReactHeaders", package: "ReactNative"),
        .product(name: "ReactNativeHeaders", package: "ReactNative"),
        .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
        .product(name: "ReactAppHeaders", package: "React-GeneratedCode"),
      ],
      path: ".",
      sources: ["MediaLibraryImageLoader.h", "MediaLibraryImageLoader.m"],
      publicHeadersPath: ".",
      linkerSettings: [
        .linkedFramework("Photos")
      ]
    )
  ]
)
