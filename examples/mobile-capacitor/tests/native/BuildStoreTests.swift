import XCTest
@testable import Store

final class BuildStoreTests: XCTestCase {
    private let root = URL.temporaryDirectory.appending(path: UUID().uuidString)
    private let server = Process()
    private var feed: URL!
    private var key: Data!

    override func setUpWithError() throws {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let output = Pipe()
        server.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        let script = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appending(path: "feed.mjs")
        server.arguments = ["node", script.path, root.appending(path: "fixtures").path]
        server.standardOutput = output
        try server.run()
        let line = String(decoding: output.fileHandleForReading.availableData, as: UTF8.self)
        let parts = line.split(whereSeparator: { $0.isWhitespace })
        guard parts.count == 2 else { throw CocoaError(.fileReadCorruptFile) }
        feed = try XCTUnwrap(URL(string: "http://127.0.0.1:\(parts[0])"))
        key = try XCTUnwrap(Data(base64Encoded: String(parts[1])))
    }

    override func tearDownWithError() throws {
        if server.isRunning {
            server.terminate()
            server.waitUntilExit()
        }
        try FileManager.default.removeItem(at: root)
    }

    private func store(_ url: URL?) -> BuildStore {
        BuildStore(feed: url, publicKey: key, runtime: "current", root: root.appending(path: "cache"))
    }

    func testActivationAndOfflineRecovery() async throws {
        let online = store(feed)
        let builds = try await online.refresh()
        var previous: URL?
        for build in builds.prefix(4) {
            let site = try await online.prepare(build)
            XCTAssertEqual(try String(contentsOf: site.appending(path: "index.html"), encoding: .utf8), String(build.pr))
            if let previous { XCTAssertTrue(FileManager.default.fileExists(atPath: previous.path)) }
            previous = site
        }

        let offline = store(nil)
        let saved = try await offline.cached()
        XCTAssertEqual(Set(saved.map(\.pr)), [1, 2, 3])
        // A changed extraction must not survive an offline activation.
        let oldSite = try XCTUnwrap(previous)
        try Data("modified".utf8).write(to: oldSite.appending(path: "index.html"))
        let recent = try XCTUnwrap(saved.first { $0.pr == 3 })
        let site = try await offline.prepare(recent)
        XCTAssertEqual(try String(contentsOf: site.appending(path: "index.html"), encoding: .utf8), String(recent.pr))

        key = Data(repeating: 1, count: 32)
        let afterKeyChange = try await store(nil).cached()
        XCTAssertTrue(afterKeyChange.isEmpty)
    }

    func testRejectsInvalidResponses() async throws {
        for (path, reason) in ["invalid": BuildStoreError.untrusted, "redirect": .network, "oversize": .network] {
            do {
                _ = try await store(feed.appending(path: path)).refresh()
                XCTFail("Unexpectedly accepted \(path)")
            } catch { XCTAssertEqual(error as? BuildStoreError, reason) }
        }
    }

    func testSharedArchiveRetainsBothRevisionsOnlineAndOffline() async throws {
        let online = store(feed)
        let builds = try await online.refresh()
        for build in builds.prefix(3) { _ = try await online.prepare(build) }

        let shared = store(feed.appending(path: "shared"))
        let published = try await shared.refresh()
        XCTAssertEqual(published.map(\.pr), [0, 43])
        XCTAssertEqual(Set(published.map(\.id)).count, 2)
        XCTAssertEqual(Set(published.map(\.sha256)).count, 1)
        for build in published { _ = try await shared.prepare(build) }

        let offline = store(nil)
        let saved = try await offline.cached()
        XCTAssertEqual(Set(saved.map(\.pr)), [0, 1, 2, 43])
        for build in published { _ = try await offline.prepare(build) }
    }

    func testRepublishedMetadataDoesNotInvalidateCachedSelection() async throws {
        let online = store(feed)
        let builds = try await online.refresh()
        _ = try await online.prepare(builds[0])

        let picker = store(feed.appending(path: "republished"))
        let saved = try await picker.cached()
        let refreshed = try await picker.refresh()
        let original = try XCTUnwrap(saved.first)
        let updated = try XCTUnwrap(refreshed.first)
        XCTAssertEqual(original.id, updated.id)
        XCTAssertNotEqual(original, updated)
        _ = try await picker.prepare(original)
        _ = try await picker.prepare(updated)
        let latest = try await store(nil).cached()
        XCTAssertEqual(latest, [updated])
    }

    func testIncompatibleTamperedIncompleteAndSymlinkBuildsCannotActivate() async throws {
        let online = store(feed)
        let builds = try await online.refresh()
        XCTAssertEqual(builds.count, 8)
        let errors: [BuildStoreError] = [.incompatible, .untrusted, .archive, .archive]
        for (build, reason) in zip(builds.dropFirst(4), errors) {
            do {
                _ = try await online.prepare(build)
                XCTFail("Unexpectedly accepted PR \(build.pr)")
            } catch { XCTAssertEqual(error as? BuildStoreError, reason) }
        }
        let saved = try await online.cached()
        XCTAssertTrue(saved.isEmpty)
    }
}
