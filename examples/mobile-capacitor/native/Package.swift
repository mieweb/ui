// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "MiewebMobileBuilds",
    platforms: [.iOS(.v16)],
    products: [.library(name: "MiewebMobileBuilds", targets: ["MiewebMobileBuilds"])],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0"),
        .package(url: "https://github.com/weichsel/ZIPFoundation.git", exact: "0.9.20"),
    ],
    targets: [
        .target(name: "MiewebMobileBuilds", dependencies: [
            .product(name: "Capacitor", package: "capacitor-swift-pm"),
            "ZIPFoundation",
        ], path: ".", exclude: ["package.json"]),
    ]
)
