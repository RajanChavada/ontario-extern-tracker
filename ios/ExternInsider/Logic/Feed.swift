import Foundation

// The postings feed (/feed/v1/postings.json), architecture section 5.1. Keys are snake_case on the wire.
// An unknown `type` or `status` fails decoding, so a new server value can never be shown as something else.

nonisolated enum PostingType: String, Decodable, Sendable {
    case vacancy
    case talentPool = "talent_pool"
    case unstated
}

nonisolated enum PostingStatus: String, Decodable, Sendable {
    case open, unconfirmed, closed
}

nonisolated enum CheckMethod: String, Decodable, Sendable {
    case manual, auto
}

/// A feed date is an ISO date ("2026-12-02") or an ISO datetime ("2026-12-02T07:42:00-05:00").
/// `day` is always the Toronto calendar day. `time` is the Toronto clock time ("07:42") and is nil for a
/// plain date, so nothing can print a time the feed never gave.
nonisolated struct FeedDate: Decodable, Equatable, Hashable, Sendable {
    let day: String
    let time: String?

    init?(_ text: String) {
        if DateText.isDay(text) {
            day = text
            time = nil
            return
        }
        let plain = ISO8601DateFormatter()
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = plain.date(from: text) ?? fractional.date(from: text) else { return nil }
        day = DateText.today(date)
        let parts = DateText.toronto.dateComponents([.hour, .minute], from: date)
        time = String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }

    init(from decoder: any Decoder) throws {
        let container = try decoder.singleValueContainer()
        let text = try container.decode(String.self)
        guard let value = FeedDate(text) else {
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not an ISO date or datetime: \(text)")
        }
        self = value
    }
}

nonisolated struct Hospital: Decodable, Identifiable, Equatable, Sendable {
    let id, name, shortName, initials: String
    let city: String?
    let region: String
    let lastChecked: FeedDate
    let checkMethod: CheckMethod
    let freshUntil: FeedDate

    enum CodingKeys: String, CodingKey {
        case id, name, initials, city, region
        case shortName = "short_name"
        case lastChecked = "last_checked"
        case checkMethod = "check_method"
        case freshUntil = "fresh_until"
    }
}

nonisolated struct PostingLink: Decodable, Equatable, Sendable {
    let label: String
    let url: String
}

nonisolated struct Posting: Decodable, Identifiable, Equatable, Sendable {
    let id, hospitalId, title: String
    let unit, location: String?
    let type: PostingType
    let status: PostingStatus
    /// YYYY-MM-DD in Toronto. Never a time.
    let closesOn: String?
    /// "HH:mm", only when the hospital states a time.
    let closesAt: String?
    let firstSeen: String?
    let lastChecked: FeedDate
    let checkMethod: CheckMethod
    let freshUntil: FeedDate
    /// Links stay strings so one bad link cannot fail the whole feed. Use `applyLink` and `sourceLink` to open them.
    let applyURL: String?
    let applyHost: String?
    let sourceURL: String
    let payText: String?
    let positions: Int?
    let openTo, note: String?
    let links: [PostingLink]?
    let url: String

    enum CodingKeys: String, CodingKey {
        case id, title, unit, location, type, status, positions, note, links, url
        case hospitalId = "hospital_id"
        case closesOn = "closes_on"
        case closesAt = "closes_at"
        case firstSeen = "first_seen"
        case lastChecked = "last_checked"
        case checkMethod = "check_method"
        case freshUntil = "fresh_until"
        case applyURL = "apply_url"
        case applyHost = "apply_host"
        case sourceURL = "source_url"
        case payText = "pay_text"
        case openTo = "open_to"
    }

    /// The only scheme a posting link may use. Display rule 1 and every outgoing link check it.
    static let secureScheme = "https"

    static func secureLink(_ text: String?) -> URL? {
        guard let text, text.hasPrefix(secureScheme + "://") else { return nil }
        return URL(string: text)
    }

    var applyLink: URL? { Posting.secureLink(applyURL) }
    var sourceLink: URL? { Posting.secureLink(sourceURL) }
}

nonisolated struct Feed: Decodable, Equatable, Sendable {
    let schema: Int
    let generatedAt: String
    let asOf: String
    let oldestCheck: FeedDate
    let staleAfterDays: Int
    /// Only on fixture feeds. A sample posting carries a SAMPLE mark wherever it is shown.
    let sample: Bool?
    let hospitals: [Hospital]
    let postings: [Posting]

    enum CodingKeys: String, CodingKey {
        case schema, sample, hospitals, postings
        case generatedAt = "generated_at"
        case asOf = "as_of"
        case oldestCheck = "oldest_check"
        case staleAfterDays = "stale_after_days"
    }

    var isSample: Bool { sample == true }

    func hospital(_ id: String) -> Hospital? { hospitals.first { $0.id == id } }
    func posting(_ id: String) -> Posting? { postings.first { $0.id == id } }
}
