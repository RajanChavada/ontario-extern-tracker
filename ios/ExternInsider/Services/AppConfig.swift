import Foundation

/// The two addresses from Info.plist (set in Config.xcconfig). Empty or missing means "not set up",
/// and the app then works from its bundle alone.
nonisolated struct AppConfig: Sendable {
    /// The public website: the postings feed and the pages the app links to.
    let siteURL: URL?
    /// The origin that serves /api.
    let apiBaseURL: URL?

    static let current = AppConfig(
        siteURL: url(Bundle.main.object(forInfoDictionaryKey: "EI_SITE_URL")),
        apiBaseURL: url(Bundle.main.object(forInfoDictionaryKey: "EI_API_BASE_URL"))
    )

    var feedURL: URL? { siteURL?.appendingPathComponent("feed/v1/postings.json") }

    /// https only, except a local server during development.
    static func url(_ value: Any?) -> URL? {
        guard let text = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty,
              let url = URL(string: text), let host = url.host else { return nil }
        let local = host == "localhost" || host == "127.0.0.1"
        return url.scheme == "https" || (url.scheme == "http" && local) ? url : nil
    }
}

/// The app's clock. A fixed one makes every date on screen repeatable.
nonisolated struct AppClock: Sendable {
    let now: @Sendable () -> Date

    static let system = AppClock { Date() }
    static func fixed(_ date: Date) -> AppClock { AppClock { date } }

    /// Today's calendar date in Ontario.
    var today: String { DateText.today(now()) }
}
