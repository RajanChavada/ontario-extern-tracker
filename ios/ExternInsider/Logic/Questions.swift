import Foundation

// Practice-question sets, architecture section 6.1. The public view is what anyone may see without a pass:
// the free questions and the locked ones as counts. The full set only ever comes from the API or, in a
// Debug build, from the bundled sample files.

nonisolated enum QuestionCategory: String, Decodable, CaseIterable, Sendable {
    case behavioural
    case clinicalScenario = "clinical_scenario"
    case prioritization

    /// The order locked rows are listed in, everywhere. Same as CATEGORY_ORDER in assets/rules.js.
    static let order: [QuestionCategory] = allCases
}

nonisolated enum QuestionFormat: String, Decodable, Sendable {
    case star, scenario, prioritization
}

nonisolated struct QuestionSource: Decodable, Equatable, Identifiable, Sendable {
    let id, url, title, fetchedOn, label: String

    enum CodingKeys: String, CodingKey {
        case id, url, title, label
        case fetchedOn = "fetched_on"
    }
}

/// Where a question came from: the id of one of the set's sources, and a short note.
nonisolated struct SourceRef: Decodable, Equatable, Sendable {
    let source: String
    let note: String
}

nonisolated struct Question: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let category: QuestionCategory
    let format: QuestionFormat
    let prompt: String
    let from: SourceRef
    let free: Bool
}

/// A posting set always names its posting, so a posting set without a posting cannot be built.
nonisolated enum QuestionScope: Equatable, Sendable {
    case posting(id: String)
    case hospital
}

nonisolated struct LockedSummary: Decodable, Equatable, Sendable {
    let category: QuestionCategory
    let count: Int
}

/// The fields a full set and its public view share.
nonisolated struct SetInfo: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let scope: QuestionScope
    let hospitalId: String
    let title: String
    /// YYYY-MM-DD.
    let generatedOn: String
    /// A sample set carries a SAMPLE mark on every question. Debug builds only.
    let isSample: Bool
    let sources: [QuestionSource]

    enum CodingKeys: String, CodingKey {
        case id, scope, hospitalId, postingId, title, generatedOn, sample, sources
    }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        hospitalId = try c.decode(String.self, forKey: .hospitalId)
        title = try c.decode(String.self, forKey: .title)
        generatedOn = try c.decode(String.self, forKey: .generatedOn)
        isSample = try c.decodeIfPresent(Bool.self, forKey: .sample) ?? false
        sources = try c.decodeIfPresent([QuestionSource].self, forKey: .sources) ?? []
        switch try c.decode(String.self, forKey: .scope) {
        case "posting":
            scope = .posting(id: try c.decode(String.self, forKey: .postingId))
        case "hospital":
            scope = .hospital
        case let other:
            throw DecodingError.dataCorruptedError(forKey: .scope, in: c, debugDescription: "Unknown scope: \(other)")
        }
    }

    var postingId: String? {
        if case .posting(let id) = scope { return id }
        return nil
    }
}

/// What anyone may see: free questions in set order, locked ones as a count per category.
nonisolated struct PublicSet: Decodable, Equatable, Identifiable, Sendable {
    let info: SetInfo
    let total: Int
    let free: [Question]
    let locked: [LockedSummary]

    enum CodingKeys: String, CodingKey { case total, free, locked }

    init(info: SetInfo, total: Int, free: [Question], locked: [LockedSummary]) {
        self.info = info
        self.total = total
        self.free = free
        self.locked = locked
    }

    init(from decoder: any Decoder) throws {
        info = try SetInfo(from: decoder)
        let c = try decoder.container(keyedBy: CodingKeys.self)
        total = try c.decode(Int.self, forKey: .total)
        free = try c.decode([Question].self, forKey: .free)
        locked = try c.decode([LockedSummary].self, forKey: .locked)
    }

    var id: String { info.id }

    /// The clamp: never more free rows than the rule allows, even if a reply were wrong.
    var shownFree: [Question] { Array(free.prefix(FreeSample.count(total))) }
    var lockedCount: Int { max(0, total - shownFree.count) }
    var isShowable: Bool { FreeSample.isShowable(total) }
}

/// The full set. Decoded only from the API with a pass, or from a Debug sample file.
nonisolated struct QuestionSet: Decodable, Equatable, Identifiable, Sendable {
    let info: SetInfo
    let questions: [Question]

    enum CodingKeys: String, CodingKey { case questions }

    init(from decoder: any Decoder) throws {
        info = try SetInfo(from: decoder)
        questions = try decoder.container(keyedBy: CodingKeys.self).decode([Question].self, forKey: .questions)
    }

    var id: String { info.id }

    /// Mirrors publicView in assets/rules.js. nil when the set breaks the free-sample rule, so it is not shown.
    func publicView() -> PublicSet? {
        let n = questions.count
        guard FreeSample.isShowable(n) else { return nil }
        let free = questions.filter(\.free)
        guard free.count == FreeSample.count(n) else { return nil }
        let locked = QuestionCategory.order.compactMap { category -> LockedSummary? in
            let count = questions.filter { !$0.free && $0.category == category }.count
            return count > 0 ? LockedSummary(category: category, count: count) : nil
        }
        return PublicSet(info: info, total: n, free: free, locked: locked)
    }
}

/// GET /api/questions: the full sets for a pass holder, the public view for everyone else.
nonisolated enum QuestionsReply: Decodable, Equatable, Sendable {
    case full([QuestionSet])
    case sample([PublicSet])

    enum CodingKeys: String, CodingKey { case access, sets }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .access) {
        case "full": self = .full(try c.decode([QuestionSet].self, forKey: .sets))
        case "sample": self = .sample(try c.decode([PublicSet].self, forKey: .sets))
        case let other:
            throw DecodingError.dataCorruptedError(forKey: .access, in: c, debugDescription: "Unknown access: \(other)")
        }
    }
}

/// shared/generated/questions-index.json: the public view of every published set, bundled for offline use.
nonisolated struct QuestionsIndex: Decodable, Equatable, Sendable {
    let sets: [PublicSet]
}
