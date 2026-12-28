// swift-tools-version: 6.0

import PackageDescription

// React Native's autolinker evaluates this package through its libs/RNCAsyncStorage
// symlink; these dependencies are relative to that generated location.
let package = Package(
    name: "RNCAsyncStorage",
    platforms: [.iOS("15.1")],
    products: [
        .library(name: "RNCAsyncStorage", targets: ["RNCAsyncStorageObjC"]),
    ],
    dependencies: [
        .package(name: "ReactNative", path: "../../../../xcframeworks"),
        .package(name: "React-GeneratedCode", path: "../../../ios"),
    ],
    targets: [
        // A target named after ios/RNCAsyncStorage.h makes SwiftPM require an
        // umbrella-header layout, which RNCAsyncStorage.xcodeproj breaks.
        .target(
            name: "RNCAsyncStorageObjC",
            dependencies: [
                .product(name: "ReactHeaders", package: "ReactNative"),
                .product(name: "ReactNativeHeaders", package: "ReactNative"),
                .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
                .product(name: "ReactAppHeaders", package: "React-GeneratedCode"),
            ],
            path: "ios",
            exclude: ["RNCAsyncStorage.xcodeproj"],
            resources: [.process("PrivacyInfo.xcprivacy")],
            publicHeadersPath: ".",
            cSettings: [
                .define("RCT_NEW_ARCH_ENABLED", to: "1"),
            ],
            cxxSettings: [
                .define("RCT_NEW_ARCH_ENABLED", to: "1"),
                .define("DEBUG", .when(configuration: .debug)),
                .define("NDEBUG", .when(configuration: .release)),
            ]
        ),
    ],
    cxxLanguageStandard: .cxx20
)
