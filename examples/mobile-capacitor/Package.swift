// swift-tools-version: 5.9
import PackageDescription

// Test the iOS build store on macOS without bringing UIKit or Capacitor into the test process.
let package = Package(
    name: "BuildStoreChecks",
    platforms: [.macOS(.v13)],
    dependencies: [
        .package(url: "https://github.com/weichsel/ZIPFoundation.git", exact: "0.9.20"),
    ],
    targets: [
        .target(name: "Store", dependencies: ["ZIPFoundation"], path: "native",
                exclude: ["BuildPicker.swift", "PreviewController.swift", "Package.swift", "package.json"],
                sources: ["BuildStore.swift"]),
        .testTarget(name: "StoreTests", dependencies: ["Store"], path: "tests/native", exclude: ["feed.mjs"]),
    ]
)
