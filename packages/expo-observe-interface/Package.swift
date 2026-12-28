// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "expo-observe-interface",
  platforms: [
    .iOS("16.4"),
    .tvOS("16.4"),
  ],
  products: [
    .library(name: "ExpoObserveInterface", targets: ["ExpoObserveInterface"])
  ],
  targets: [
    .target(
      name: "ExpoObserveInterface",
      path: "ios/ExpoObserveInterface"
    )
  ],
  swiftLanguageModes: [.v6]
)
