// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "expo-modules-core",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(
      name: "ExpoModulesCore",
      targets: ["ExpoModulesCore_common_cpp", "ExpoModulesCore_ios_objc", "ExpoModulesCore"]
    ),
    .library(
      name: "ExpoModulesWorklets",
      targets: ["ExpoModulesWorklets_ios_objc", "ExpoModulesWorklets"]
    ),
    .library(name: "ExpoModulesWorkletsAdapter", targets: ["ExpoModulesWorkletsAdapter"]),
  ],
  targets: [
    .target(
      name: "ExpoModulesCore_common_cpp",
      path: "common/cpp",
      sources: ["fabric"],
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesCore_ios_objc",
      dependencies: ["ExpoModulesCore_common_cpp"],
      path: "ios/ExpoModulesCoreObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesCore",
      dependencies: ["ExpoModulesCore_ios_objc", "ExpoModulesCore_common_cpp"],
      path: "ios",
      exclude: [
        "Benchmarks",
        "ExpoModulesCoreObjC",
        "Tests",
        "Worklets",
        "WorkletsAdapter",
        "WorkletsTests",
      ]
    ),
    .target(
      name: "ExpoModulesWorklets_ios_objc",
      path: "ios/Worklets/ExpoModulesWorkletsObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesWorklets",
      dependencies: ["ExpoModulesWorklets_ios_objc"],
      path: "ios/Worklets",
      exclude: ["ExpoModulesWorkletsObjC"]
    ),
    .target(
      name: "ExpoModulesWorkletsAdapter",
      path: "ios/WorkletsAdapter",
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v6]
)
