// swift-tools-version: 6.2
import PackageDescription

// Only `et prebuild` builds this manifest. Apps link expo-dev-menu as a prebuilt Debug and
// Release-stub pair and never build it from source. `et prebuild` replaces the
// `../ExpoModulesCoreHeaders` dependency with the ExpoModulesCore dependency from spm.config.json.
let package = Package(
  name: "expo-dev-menu",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "EXDevMenu", targets: ["EXDevMenuObjC", "EXDevMenu", "EXDevMenuAppInfoObjC"])
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders")
  ],
  targets: [
    .target(
      name: "EXDevMenuObjC",
      path: "ios/EXDevMenuObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "EXDevMenu",
      dependencies: [
        "EXDevMenuObjC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
      ],
      path: "ios",
      sources: ["EXDevMenu"],
      resources: [.process("Assets.xcassets")]
    ),
    // `EXDevMenuAppInfo` is declared in `EXDevMenuObjC`, which the Swift target uses, and implemented
    // here, where it calls into the Swift target. `et prebuild` requires an existing public headers
    // directory, and this target has no public headers, so it names its own folder.
    .target(
      name: "EXDevMenuAppInfoObjC",
      dependencies: ["EXDevMenuObjC", "EXDevMenu"],
      path: "ios/EXDevMenuAppInfoObjC",
      publicHeadersPath: "."
    ),
  ],
  swiftLanguageModes: [.v5]
)
