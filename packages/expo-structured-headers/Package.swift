// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "expo-structured-headers",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(name: "ExpoStructuredHeaders", targets: ["ExpoStructuredHeaders"])
  ],
  targets: [
    .target(
      name: "ExpoStructuredHeaders",
      path: "ios/ExpoStructuredHeaders"
    )
  ],
  swiftLanguageModes: [.v6]
)
