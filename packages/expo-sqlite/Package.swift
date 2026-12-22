// swift-tools-version: 6.2
import PackageDescription

// Expo's SwiftPM plugin builds this manifest through a symlink to this directory at
// `<app>/ios/build/generated/autolinking/expo/direct/expo-sqlite`. Relative package paths
// such as `../ExpoModulesCoreHeaders` resolve against that symlink, not against this directory.
// The plugin generates `../ExpoSQLiteConfig` there from the app's Podfile.properties.json: its
// header ExpoSQLiteConfig/ExpoSQLiteConfig.h holds the SQLite compile flags that
// ExpoSQLite.podspec passes.

let package = Package(
  name: "expo-sqlite",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoSQLite", targets: ["ExpoSQLite"]),
    // The plugin links this product only when `expo.sqlite.withSQLiteVecExtension` is "true".
    .library(name: "ExpoSQLiteVec", targets: ["vec"]),
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders"),
    .package(path: "../ExpoSQLiteConfig"),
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
      dependencies: [
        .product(name: "ExpoSQLiteConfig", package: "ExpoSQLiteConfig")
      ],
      path: "ios/ExpoSQLiteC",
      // The SQLCipher amalgamation does not compile without NDEBUG. Plain SQLite defines it
      // itself unless SQLITE_DEBUG is set, so it builds the same either way.
      cSettings: [.define("NDEBUG")],
      linkerSettings: [.linkedFramework("Security")]
    ),
    .binaryTarget(name: "vec", path: "ios/vec.xcframework"),
  ],
  swiftLanguageModes: [.v5]
)
