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
      targets: ["ExpoModulesCore_common_cpp", "ExpoModulesCoreObjC", "ExpoModulesCore"]
    ),
    .library(
      name: "ExpoModulesWorklets",
      targets: ["ExpoModulesWorkletsObjC", "ExpoModulesWorklets"]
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
      name: "ExpoModulesCoreObjC",
      dependencies: ["ExpoModulesCore_common_cpp"],
      path: "ios/ExpoModulesCoreObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesCore",
      dependencies: ["ExpoModulesCoreObjC", "ExpoModulesCore_common_cpp"],
      path: "ios/ExpoModulesCore"
    ),
    .target(
      name: "ExpoModulesWorkletsObjC",
      path: "ios/ExpoModulesWorkletsObjC",
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesWorklets",
      dependencies: ["ExpoModulesWorkletsObjC"],
      path: "ios/ExpoModulesWorklets"
    ),
    .target(
      name: "ExpoModulesWorkletsAdapter",
      path: "ios/ExpoModulesWorkletsAdapter",
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v6]
)
