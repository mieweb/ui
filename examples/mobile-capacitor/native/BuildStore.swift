import Foundation
import CryptoKit
import ZIPFoundation

struct MobileBuild: Codable, Identifiable, Equatable {
    let pr: Int
    let sha, title, author, runtime, sha256, builtAt: String
    let bytes: Int
    // Main and a PR can point at the same commit and archive.
    var id: String { "\(pr)-\(sha)-\(sha256)" }
}

enum BuildStoreError: Error {
    case configuration, network, untrusted, incompatible, archive, storage
}

// Keep the exact bytes the publisher signed, including when restoring offline.
private struct SignedBuild: Codable {
    let payload, signature: Data
}

// One request per session. Only URLSession's serial delegate queue mutates
// the running byte budget. Reject oversized streams even without a length.
private final class Download: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let output: FileHandle
    private let done: CheckedContinuation<Void, Error>
    private var remaining: Int
    private var failure: BuildStoreError?

    init(_ output: FileHandle, limit: Int, done: CheckedContinuation<Void, Error>) {
        self.output = output
        self.remaining = limit
        self.done = done
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        let allowed = (response as? HTTPURLResponse)?.statusCode == 200
            && response.url == dataTask.originalRequest?.url && response.expectedContentLength <= remaining
        completionHandler(allowed ? .allow : .cancel)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard failure == nil else { return }
        if data.count > remaining {
            failure = .network
        } else {
            remaining -= data.count
            do { try output.write(contentsOf: data) } catch { failure = .storage }
        }
        if failure != nil { dataTask.cancel() }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let failure { done.resume(throwing: failure) }
        else if error != nil { done.resume(throwing: BuildStoreError.network) }
        else { done.resume() }
    }
}

actor BuildStore {
    private let feed: URL?
    private let key: Curve25519.Signing.PublicKey?
    private let runtime: String
    private let files = FileManager.default
    private let root: URL
    private var catalog: [String: SignedBuild] = [:]
    private var active: (digest: String, site: URL)?

    init(feed: URL?, publicKey: Data?, runtime: String,
         root: URL = URL.applicationSupportDirectory.appending(path: "MobileBuilds", directoryHint: .isDirectory)) {
        self.feed = feed
        key = publicKey.flatMap { try? Curve25519.Signing.PublicKey(rawRepresentation: $0) }
        self.runtime = runtime
        self.root = root
    }

    private func download(_ name: String, limit: Int) async throws -> URL {
        guard let feed, let host = feed.host?.lowercased(), !host.isEmpty,
              feed.user == nil, feed.password == nil, feed.query == nil, feed.fragment == nil,
              feed.scheme == "https" || (feed.scheme == "http" &&
                  ["localhost", "127.0.0.1", "[::1]"].contains(host))
        else { throw BuildStoreError.configuration }

        let url = feed.appendingPathComponent(name)
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForResource = 180
        let file = files.temporaryDirectory.appending(path: UUID().uuidString)
        do {
            try Data().write(to: file, options: .withoutOverwriting)
            let output = try FileHandle(forWritingTo: file)
            defer { try? output.close() }
            try await withCheckedThrowingContinuation { done in
                let delegate = Download(output, limit: limit, done: done)
                let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
                session.dataTask(with: url).resume()
                session.finishTasksAndInvalidate()
            }
            return file
        } catch {
            try? files.removeItem(at: file)
            throw error as? BuildStoreError ?? .storage
        }
    }

    private func verified(_ signed: SignedBuild) throws -> MobileBuild {
        guard let key, key.isValidSignature(signed.signature, for: signed.payload),
              let build = try? JSONDecoder().decode(MobileBuild.self, from: signed.payload),
              build.pr >= 0, !build.runtime.isEmpty,
              build.sha.wholeMatch(of: #/[a-f0-9]{40}/#) != nil,
              build.sha256.wholeMatch(of: #/[a-f0-9]{64}/#) != nil,
              (1...128 * 1024 * 1024).contains(build.bytes)
        else { throw BuildStoreError.untrusted }
        return build
    }

    func refresh() async throws -> [MobileBuild] {
        guard key != nil else { throw BuildStoreError.configuration }
        let url = try await download("catalog.json", limit: 1024 * 1024)
        defer { try? files.removeItem(at: url) }
        guard let entries = try? JSONDecoder().decode([SignedBuild].self, from: Data(contentsOf: url)),
              entries.count <= 256 else { throw BuildStoreError.untrusted }
        var next: [String: SignedBuild] = [:]
        var builds: [MobileBuild] = []
        for entry in entries {
            let build = try verified(entry)
            if next[build.id] == nil {
                next[build.id] = entry
                builds.append(build)
            }
        }
        catalog = next
        return builds
    }

    private func recent() throws -> [URL] {
        if !files.fileExists(atPath: root.path) { return [] }
        let contents = try files.contentsOfDirectory(at: root, includingPropertiesForKeys: [.contentModificationDateKey])
        func modified(_ url: URL) -> Date {
            (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast
        }
        return contents.filter { $0.lastPathComponent.wholeMatch(of: #/[a-f0-9]{64}/#) != nil }
            .sorted { modified($0) > modified($1) }
    }

    private func metadata(at folder: URL) -> [(build: MobileBuild, entry: SignedBuild)] {
        guard let data = try? Data(contentsOf: folder.appending(path: "entry.json")) else { return [] }
        let decoder = JSONDecoder()
        // Older caches kept just one signed entry per ZIP.
        let entries = (try? decoder.decode([SignedBuild].self, from: data))
            ?? (try? decoder.decode(SignedBuild.self, from: data)).map { [$0] } ?? []
        return entries.compactMap { entry in
            guard let build = try? verified(entry), build.sha256 == folder.lastPathComponent else { return nil }
            return (build, entry)
        }
    }

    func cached() throws -> [MobileBuild] {
        guard key != nil else { return [] }
        do {
            return try recent().flatMap { folder -> [MobileBuild] in
                guard files.fileExists(atPath: folder.appending(path: "build.zip").path) else { return [] }
                return metadata(at: folder).map(\.build)
            }
        } catch { throw BuildStoreError.storage }
    }

    private func matches(_ archive: URL, _ build: MobileBuild) -> Bool {
        guard let size = try? archive.resourceValues(forKeys: [.fileSizeKey]).fileSize, size == build.bytes,
              let data = try? Data(contentsOf: archive, options: .mappedIfSafe) else { return false }
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() == build.sha256
    }

    func prepare(_ build: MobileBuild) async throws -> URL {
        guard build.runtime == runtime else { throw BuildStoreError.incompatible }
        guard build.sha256.wholeMatch(of: #/[a-f0-9]{64}/#) != nil else { throw BuildStoreError.untrusted }
        let folder = root.appending(path: build.sha256, directoryHint: .isDirectory)
        // A refresh may have changed the title or publication time of a cached row.
        let saved = metadata(at: folder).first { $0.build == build }
        guard let entry = saved?.entry ?? catalog[build.id], try verified(entry) == build
        else { throw BuildStoreError.untrusted }

        let cachedZip = folder.appending(path: "build.zip")
        let local = matches(cachedZip, build)
        let zip = local ? cachedZip : try await download(build.sha256 + ".zip", limit: build.bytes)
        defer { if !local { try? files.removeItem(at: zip) } }
        guard local || matches(zip, build) else { throw BuildStoreError.untrusted }

        // Always expand from the verified ZIP. Never reuse an editable web root.
        let site = root.appending(path: ".site-" + UUID().uuidString, directoryHint: .isDirectory)
        do {
            try files.createDirectory(at: site, withIntermediateDirectories: true)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            var directory = root
            try directory.setResourceValues(values)
            try extract(zip, into: site)
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
            if !local {
                if files.fileExists(atPath: cachedZip.path) { try files.removeItem(at: cachedZip) }
                try files.moveItem(at: zip, to: cachedZip)
            }
            // Merge after the download so another activation cannot lose its metadata.
            let others = metadata(at: folder).filter { $0.build.id != build.id }.map(\.entry)
            try JSONEncoder().encode([entry] + others).write(to: folder.appending(path: "entry.json"), options: .atomic)
            prune(keeping: build.sha256, site: site)
            active = (build.sha256, site)
            return site
        } catch {
            try? files.removeItem(at: site)
            throw error as? BuildStoreError ?? .storage
        }
    }

    // The old WebView can still be reading its files until the caller switches.
    private func prune(keeping digest: String, site: URL) {
        let keep = Set([digest, active?.digest].compactMap { $0 })
        let others = (try? recent())?.filter { !keep.contains($0.lastPathComponent) } ?? []
        for folder in others.dropFirst(3 - keep.count) { try? files.removeItem(at: folder) }
        for url in (try? files.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? [] {
            // FileManager can enumerate the same parent via /private/var instead of /var.
            let name = url.lastPathComponent
            if name.hasPrefix(".site-"), name != site.lastPathComponent, name != active?.site.lastPathComponent {
                try? files.removeItem(at: url)
            }
        }
    }

    private func extract(_ zip: URL, into site: URL) throws {
        guard let archive = try? Archive(url: zip, accessMode: .read, pathEncoding: nil) else { throw BuildStoreError.archive }
        var remaining: UInt64 = 512 * 1024 * 1024
        var paths = Set<String>()
        for (index, entry) in archive.enumerated() {
            let name = entry.path
            guard index < 10_000, entry.type != .symlink,
                  !name.hasPrefix("/"), !name.contains("\\"), !name.contains(":"), !name.contains("\0"),
                  !name.split(separator: "/").contains(where: { $0 == "." || $0 == ".." }),
                  entry.uncompressedSize <= min(remaining, 128 * 1024 * 1024)
            else { throw BuildStoreError.archive }
            if entry.type == .directory { continue }
            guard !name.isEmpty, !name.hasSuffix("/"), !name.contains("//"),
                  paths.insert(name).inserted else { throw BuildStoreError.archive }
            remaining -= entry.uncompressedSize
            let url = site.appendingPathComponent(name)
            try files.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try Data().write(to: url, options: .withoutOverwriting)
            let output = try FileHandle(forWritingTo: url)
            defer { try? output.close() }
            // Enforce actual bytes as well as the sizes declared in the ZIP.
            var left = entry.uncompressedSize
            let checksum = try? archive.extract(entry) { chunk in
                guard chunk.count <= left else { throw BuildStoreError.archive }
                left -= UInt64(chunk.count)
                try output.write(contentsOf: chunk)
            }
            guard left == 0, checksum == entry.checksum else { throw BuildStoreError.archive }
        }
        guard paths.isSuperset(of: ["index.html", "storybook.html", "iframe.html", "index.json"]),
              paths.contains(where: { $0.hasPrefix("playground-assets/") }),
              paths.contains(where: { $0.hasPrefix("kerebron-wasm/") })
        else { throw BuildStoreError.archive }
    }
}
