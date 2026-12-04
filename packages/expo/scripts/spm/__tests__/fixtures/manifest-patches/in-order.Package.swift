// swift-tools-version:5.3

import PackageDescription

let package = Package(
    name: "libdav1d",
    platforms: [
        .macOS(.v10_11), .iOS(.v9), .tvOS(.v9), .watchOS(.v2)
    ],
    products: [
        .library(
            name: "libdav1d",
            targets: ["libdav1d"]),
    ],
    targets: [
        .target(
            name: "libdav1d",
            dependencies: [],
            path: ".",
            exclude: ["dav1d/src/arm/32", "dav1d/src/x86/32", "dav1d/tools", "dav1d/tests"],
            sources: ["dav1d/src", "generate/src"],
            cSettings: [.headerSearchPath("dav1d"), .headerSearchPath("generate")]
        )
    ]
)
