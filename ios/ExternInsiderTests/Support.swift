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

/// Files copied into the test bundle. Tests never read the repo on disk.
nonisolated enum Repo {
    static func object(_ path: String) throws -> [String: Any] {
        let data = try Fixture.data((path as NSString).lastPathComponent.replacingOccurrences(of: ".json", with: ""))
        return try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    /// Every Swift file of the app target, copied to AppSources in the bundle.
    static func appSources() -> [URL] {
        let folder = Fixture.bundle.bundleURL.appendingPathComponent("AppSources")
        let all = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.allObjects as? [URL] ?? []
        return all.filter { $0.pathExtension == "swift" }.sorted { $0.path < $1.path }
    }
}
