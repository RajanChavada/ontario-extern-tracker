import Foundation

nonisolated enum FeedRefresh: Equatable, Sendable {
    /// No site address is set in this build, so there is nothing to fetch.
    case notSetUp
    case updated(Feed)
    case unchanged
    /// The fetch failed. The app keeps showing the feed it has.
    case failed
}

@MainActor protocol FeedLoading: AnyObject {
    /// The feed to show right away: the newest of the disk copy and the bundled feed.
    func stored() -> Feed
    func refresh() async -> FeedRefresh
}

/// The real feed: bundled with the app, refreshed from the website when a site address is set, kept on disk.
final class FeedClient: FeedLoading {
    private static let etagKey = "ei.feed.etag"

    private let url: URL?
    private let session: URLSession
    private let defaults: UserDefaults

    init(url: URL? = AppConfig.current.feedURL, session: URLSession = .shared, defaults: UserDefaults = .standard) {
        self.url = url
        self.session = session
        self.defaults = defaults
    }

    func stored() -> Feed {
        let bundled = FeedClient.bundled("postings")
        guard let data = try? Data(contentsOf: FeedClient.cacheFile),
              let cached = try? JSONDecoder().decode(Feed.self, from: data),
              cached.generatedAt > bundled.generatedAt else { return bundled }
        return cached
    }

    func refresh() async -> FeedRefresh {
        guard let url else { return .notSetUp }
        var request = URLRequest(url: url)
        request.cachePolicy = .reloadIgnoringLocalCacheData
        let haveCopy = FileManager.default.fileExists(atPath: FeedClient.cacheFile.path)
        if haveCopy, let etag = defaults.string(forKey: FeedClient.etagKey) {
            request.setValue(etag, forHTTPHeaderField: "If-None-Match")
        }
        guard let (data, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else {
            return .failed
        }
        if http.statusCode == 304 { return .unchanged }
        guard http.statusCode == 200, let feed = try? JSONDecoder().decode(Feed.self, from: data) else { return .failed }
        try? data.write(to: FeedClient.cacheFile, options: .atomic)
        defaults.set(http.value(forHTTPHeaderField: "ETag"), forKey: FeedClient.etagKey)
        return feed.generatedAt >= stored().generatedAt ? .updated(feed) : .unchanged
    }

    nonisolated static var cacheFile: URL {
        let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        return folder.appendingPathComponent("feed-v1.json")
    }

    nonisolated static func clearCache() {
        try? FileManager.default.removeItem(at: cacheFile)
    }

    /// A feed file from the app bundle. The build phase always copies postings.json, so a missing file is a broken build.
    nonisolated static func bundledData(_ name: String) -> Data {
        guard let url = Bundle.main.url(forResource: name, withExtension: "json"), let data = try? Data(contentsOf: url) else {
            fatalError("\(name).json is missing from the app bundle. Check the Copy shared content build phase.")
        }
        return data
    }

    nonisolated static func bundled(_ name: String) -> Feed {
        do {
            return try JSONDecoder().decode(Feed.self, from: bundledData(name))
        } catch {
            fatalError("\(name).json does not match Feed.swift: \(error)")
        }
    }
}

#if DEBUG
/// Fixture feeds for tests and demo launches (-EIFeed). Debug builds only.
/// All four start from shared/fixtures/v31-feed.json, the sample feed that mirrors the mock-ups.
final class FixtureFeedClient: FeedLoading {
    nonisolated enum Kind: String, CaseIterable, Sendable {
        /// The sample feed as written.
        case v31
        /// Every posting closed, every hospital checked today.
        case empty
        /// One hospital (Sunnybrook) was last checked two days ago and is past its fresh-until day.
        case stale
        /// The sample feed, and every refresh fails.
        case offline
    }

    let kind: Kind
    private let feed: Feed

    init(_ kind: Kind, today: String) {
        self.kind = kind
        feed = FixtureFeedClient.feed(kind, today: today)
    }

    func stored() -> Feed { feed }

    func refresh() async -> FeedRefresh {
        kind == .offline ? .failed : .unchanged
    }

    nonisolated static let staleHospitalID = "sunnybrook-health-sciences-centre"

    nonisolated static func feed(_ kind: Kind, today: String) -> Feed {
        let data = FeedClient.bundledData("v31-feed")
        guard kind == .empty || kind == .stale,
              var root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              var hospitals = root["hospitals"] as? [[String: Any]],
              var postings = root["postings"] as? [[String: Any]] else {
            return decode(data)
        }
        switch kind {
        case .empty:
            let checked = "\(today)T07:42:00-05:00"
            let fresh = DateText.addDays(today, Contract.shared.feed.freshDays) ?? today
            root["oldest_check"] = checked
            hospitals = hospitals.map { $0.merging(["last_checked": checked, "fresh_until": fresh]) { $1 } }
            postings = postings.map { $0.merging(["last_checked": checked, "fresh_until": fresh, "status": "closed"]) { $1 } }
        case .stale:
            let checked = DateText.addDays(today, -2) ?? today
            let fresh = DateText.addDays(today, -1) ?? today
            hospitals = hospitals.map { hospital in
                hospital["id"] as? String == staleHospitalID
                    ? hospital.merging(["last_checked": checked, "fresh_until": fresh]) { $1 } : hospital
            }
            postings = postings.map { posting in
                guard posting["hospital_id"] as? String == staleHospitalID else { return posting }
                var changed = posting.merging(["last_checked": checked, "fresh_until": fresh]) { $1 }
                if posting["status"] as? String == "open" { changed["first_seen"] = checked }
                return changed
            }
        case .v31, .offline:
            break
        }
        root["hospitals"] = hospitals
        root["postings"] = postings
        guard let changed = try? JSONSerialization.data(withJSONObject: root) else { return decode(data) }
        return decode(changed)
    }

    nonisolated private static func decode(_ data: Data) -> Feed {
        do {
            return try JSONDecoder().decode(Feed.self, from: data)
        } catch {
            fatalError("The fixture feed does not match Feed.swift: \(error)")
        }
    }
}
#endif
