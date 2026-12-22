// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-media-library`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
let package = Package(
  name: "expo-media-library",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoMediaLibrary", targets: ["ExpoMediaLibrary"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders")
  ],
  targets: [
    .target(
      name: "ExpoMediaLibrary",
      dependencies: [
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders")
      ],
      path: "ios",
      exclude: ["ExpoMediaLibrary.podspec", "Tests", "ImageLoader"],
      resources: [.copy("PrivacyInfo.xcprivacy")],
      linkerSettings: [
        .linkedFramework("Photos"),
        .linkedFramework("PhotosUI"),
      ]
    )
  ],
  swiftLanguageModes: [.v5]
)
