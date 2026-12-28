// swift-tools-version: 6.2
import PackageDescription

// Only `et prebuild` builds this manifest. Apps link expo-dev-launcher as a prebuilt Debug and
// Release-stub pair and never build it from source. `et prebuild` replaces the
// `../ExpoModulesCoreHeaders` dependency with the ExpoModulesCore dependency from spm.config.json.
let package = Package(
  name: "expo-dev-launcher",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(
      name: "EXDevLauncher",
      targets: ["EXDevLauncherObjC", "EXDevLauncher", "EXDevLauncherControllerObjC"]
    )
  ],
  dependencies: [
    .package(path: "../ExpoModulesCoreHeaders")
  ],
  targets: [
    .target(
      name: "EXDevLauncherObjC",
      path: "ios/EXDevLauncherObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "EXDevLauncher",
      dependencies: [
        "EXDevLauncherObjC",
        .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
      ],
      path: "ios",
      sources: ["EXDevLauncher"],
      resources: [.process("Assets.xcassets")]
    ),
    // `EXDevLauncherController` and `EXDevLauncherManifestParser` are declared in
    // `EXDevLauncherObjC`, which the Swift target uses, and implemented here, where they call into
    // the Swift target.
    .target(
      name: "EXDevLauncherControllerObjC",
      dependencies: ["EXDevLauncherObjC", "EXDevLauncher"],
      path: "ios/EXDevLauncherControllerObjC",
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v5]
)
