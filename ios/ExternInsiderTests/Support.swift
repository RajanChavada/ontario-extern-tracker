import Foundation
import Testing
@testable import ExternInsider

nonisolated private final class BundleToken {}

/// Fixtures are copied into the test bundle by the "Copy test fixtures" build phase.
nonisolated enum Fixture {
    static let bundle = Bundle(for: BundleToken.self)

    static func data(_ name: String, _ ext: String = "json") throws -> Data {
        let url = try #require(bundle.url(forResource: name, withExtension: ext), "\(name).\(ext) is missing from the test bundle")
        return try Data(contentsOf: url)
    }

    static func decode<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
        try JSONDecoder().decode(type, from: data(name))
    }
}

/// The repo on disk. The simulator shares the Mac's file system, so tests can read the sources they lint.
nonisolated enum Repo {
    /// This file is ios/ExternInsiderTests/Support.swift.
    static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    static func object(_ path: String) throws -> [String: Any] {
        let data = try Data(contentsOf: root.appendingPathComponent(path))
        return try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    /// Every Swift file of the app target.
    static func appSources() -> [URL] {
        let folder = root.appendingPathComponent("ios/ExternInsider")
        let all = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.allObjects as? [URL] ?? []
        return all.filter { $0.pathExtension == "swift" }.sorted { $0.path < $1.path }
    }
}
