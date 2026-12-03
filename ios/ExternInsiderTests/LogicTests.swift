import Foundation
import Testing
@testable import ExternInsider

// MARK: Free sample

nonisolated private struct FreeSampleFile: Decodable {
    nonisolated struct Case: Decodable {
        let n, free: Int
        let showable: Bool
    }
    let cases: [Case]
}

@Test func freeSampleMatchesTheSharedFixture() throws {
    let cases = try Fixture.decode(FreeSampleFile.self, "free-sample").cases
    #expect(cases.map(\.n) == Array(0...200))
    for c in cases {
        #expect(FreeSample.count(c.n) == c.free, "n = \(c.n)")
        #expect(FreeSample.isShowable(c.n) == c.showable, "n = \(c.n)")
        #expect(FreeSample.count(c.n) * 2 < max(c.n, 1), "fewer than half at n = \(c.n)")
        #expect(FreeSample.count(c.n) <= Contract.shared.questions.freeMax)
    }
    #expect([3, 6, 9, 12].map(FreeSample.count) == [1, 2, 4, 5])
}

// MARK: Feed rules

nonisolated private struct FeedRulesFile: Decodable {
    nonisolated struct Expect: Decodable {
        let status: PostingStatus
        let stale: Bool
        let daysLeft: Int?
        let showTimeNotStated: Bool
    }
    nonisolated struct Case: Decodable {
        let name, today: String
        let posting: Posting
        let hospital: Hospital
        let expect: Expect
    }
    let staleAfterDays: Int
    let cases: [Case]
}

@Test func feedRulesEqualTheJavaScriptRuleOnEveryCase() throws {
    let file = try Fixture.decode(FeedRulesFile.self, "feed-rules")
    #expect(file.cases.count >= 83, "the fixture grows when the data is re-checked")
    for c in file.cases {
        let got = FeedRules.displayState(c.posting, hospital: c.hospital, today: c.today, staleAfterDays: file.staleAfterDays)
        let want = DisplayState(status: c.expect.status, stale: c.expect.stale, daysLeft: c.expect.daysLeft, showTimeNotStated: c.expect.showTimeNotStated)
        #expect(got == want, "\(c.name)")
    }
}

// MARK: Entitlement

nonisolated private struct EntitlementFile: Decodable {
    nonisolated struct Case: Decodable {
        let name: String
        let rows: [PurchaseRow]
        let hasPass: Bool
    }
    let cases: [Case]
}

@Test func hasPassMatchesTheSharedFixture() throws {
    let cases = try Fixture.decode(EntitlementFile.self, "entitlement").cases
    #expect(cases.count >= 14)
    for c in cases {
        #expect(Entitlement.hasPass(c.rows) == c.hasPass, "\(c.name)")
    }
}

// MARK: Pass state

nonisolated private struct PassStateFile: Decodable {
    nonisolated struct Store: Decodable {
        let kind: String
        let owned, revoked: Bool?
    }
    nonisolated struct Case: Decodable {
        let name: String
        let store: Store
        let server: String
        let expect: String
    }
    let cases: [Case]
}

nonisolated private func storeState(_ s: PassStateFile.Store) -> StoreState? {
    switch s.kind {
    case "loading": .loading
    case "unavailable": .unavailable
    case "pending": .pending
    case "ready": .ready(owned: s.owned ?? false, revoked: s.revoked ?? false)
    default: nil
    }
}

nonisolated private let serverStates: [String: ServerState] = [
    "signedOut": .signedOut, "unknown": .unknown, "noPass": .noPass, "active": .active, "refunded": .refunded,
]

nonisolated private let passStates: [String: PassState] = [
    "unknown": .unknown, "loading": .loading, "unavailable": .unavailable, "notPurchased": .notPurchased,
    "pending": .pending, "active:apple": .active(.apple), "active:web": .active(.web), "refunded": .refunded,
]

@Test func passStateReducerMatchesItsFixture() throws {
    let cases = try Fixture.decode(PassStateFile.self, "pass-state").cases
    #expect(cases.count == 35, "7 store states by 5 server states")
    for c in cases {
        let store = try #require(storeState(c.store), "\(c.name)")
        let server = try #require(serverStates[c.server], "\(c.name)")
        let want = try #require(passStates[c.expect], "\(c.name)")
        #expect(Entitlement.passState(store: store, server: server) == want, "\(c.name)")
    }
}

@Test func applePurchaseWinsWhenBothSourcesAreActive() {
    #expect(Entitlement.passState(store: .ready(owned: true, revoked: false), server: .active) == .active(.apple))
    #expect(Entitlement.passState(store: .ready(owned: false, revoked: false), server: .active) == .active(.web))
    #expect(PassState.active(.web).isActive && !PassState.refunded.isActive)
}

// MARK: Dates

@Test func dateTextCases() throws {
    let morning = try #require(ISO8601DateFormatter().date(from: "2026-12-02T09:41:00-05:00"))
    let lateEveningInToronto = try #require(ISO8601DateFormatter().date(from: "2026-12-03T03:00:00Z"))
    #expect(DateText.today(morning) == "2026-12-02")
    #expect(DateText.today(lateEveningInToronto) == "2026-12-02")

    #expect(DateText.daysBetween("2026-12-02", "2026-12-19") == 17)
    #expect(DateText.daysBetween("2026-12-19", "2026-12-02") == -17)
    #expect(DateText.daysBetween("2026-12-31", "2027-01-01") == 1)
    #expect(DateText.daysBetween("2028-02-28", "2028-03-01") == 2)
    #expect(DateText.daysBetween("2026-12-02", "soon") == nil)
    #expect(DateText.addDays("2026-12-02", -4) == "2026-11-28")
    #expect(DateText.addDays("2026-12-30", 3) == "2027-01-02")
    #expect(DateText.isDay("2026-12-02") && !DateText.isDay("2026-02-30") && !DateText.isDay("2026-12-2"))

    #expect(DateText.monthDay("2026-12-12") == "Dec 12")
    #expect(DateText.weekdayMonthDay("2026-12-04") == "Fri, Dec 4")
    #expect(DateText.monthDayYear("2026-12-01") == "Dec 1, 2026")
    #expect(DateText.full("2026-12-12") == "Sat, Dec 12, 2026")
    #expect(DateText.closes("2026-12-04", withWeekday: true) == "Closes Fri, Dec 4")
    #expect(DateText.closes("2026-12-19", withWeekday: false) == "Closes Dec 19")

    #expect(DateText.clock("07:42") == "7:42 a.m.")
    #expect(DateText.clock("23:59") == "11:59 p.m.")
    #expect(DateText.clock("12:00") == "12:00 p.m.")
    #expect(DateText.clock("00:05") == "12:05 a.m.")
    #expect(DateText.clock("7") == nil)
}

@Test func aFeedDatePrintsATimeOnlyWhenTheFeedGaveOne() throws {
    let withTime = try #require(FeedDate("2026-12-02T12:42:00Z"))
    #expect(withTime.day == "2026-12-02" && withTime.time == "07:42")
    #expect(DateText.checked(withTime, today: "2026-12-02") == "today at 7:42 a.m. ET")

    let dateOnly = try #require(FeedDate("2026-11-28"))
    #expect(dateOnly.time == nil)
    #expect(DateText.checked(dateOnly, today: "2026-12-02") == "Nov 28")
    #expect(DateText.checked(dateOnly, today: "2026-11-28") == "today")
    #expect(FeedDate("yesterday") == nil)
}

// MARK: Questions

nonisolated private func setJSON(scope: String, postingId: String?, free: [Bool]) -> Data {
    let categories = ["behavioural", "behavioural", "clinical_scenario", "prioritization", "behavioural", "clinical_scenario"]
    let formats = ["star", "star", "scenario", "prioritization", "star", "scenario"]
    let questions: [[String: Any]] = free.enumerated().map { i, isFree in
        ["id": "q\(i + 1)", "category": categories[i % 6], "format": formats[i % 6], "prompt": "Prompt \(i + 1)",
         "from": ["source": "posting", "note": "a note"], "free": isFree]
    }
    var set: [String: Any] = [
        "id": "set-1", "scope": scope, "hospitalId": "hospital-1", "title": "A set", "generatedOn": "2026-12-01",
        "status": "draft", "sample": true,
        "sources": [["id": "posting", "url": "https://example.org/p", "title": "T", "fetched_on": "2026-12-01", "label": "the posting"]],
        "questions": questions,
    ]
    if let postingId { set["postingId"] = postingId }
    return try! JSONSerialization.data(withJSONObject: set)
}

@Test func publicViewShowsFreeQuestionsAndLockedCountsOnly() throws {
    let data = setJSON(scope: "posting", postingId: "posting-1", free: [true, false, true, false, false, false])
    let set = try JSONDecoder().decode(QuestionSet.self, from: data)
    #expect(set.info.scope == .posting(id: "posting-1") && set.info.isSample)
    let view = try #require(set.publicView())
    #expect(view.total == 6 && view.free.map(\.id) == ["q1", "q3"])
    #expect(view.locked == [
        LockedSummary(category: .behavioural, count: 2),
        LockedSummary(category: .clinicalScenario, count: 1),
        LockedSummary(category: .prioritization, count: 1),
    ])
    #expect(view.shownFree.count + view.lockedCount == view.total)
}

@Test func aSetThatBreaksTheFreeSampleRuleIsNotShown() throws {
    let tooManyFree = try JSONDecoder().decode(QuestionSet.self, from: setJSON(scope: "hospital", postingId: nil, free: [true, true, true, false, false, false]))
    #expect(tooManyFree.publicView() == nil)
    let tooSmall = try JSONDecoder().decode(QuestionSet.self, from: setJSON(scope: "hospital", postingId: nil, free: [false, false]))
    #expect(tooSmall.publicView() == nil)
}

@Test func aPostingSetWithoutAPostingDoesNotDecode() {
    let data = setJSON(scope: "posting", postingId: nil, free: [true, false, false])
    #expect(throws: (any Error).self) { try JSONDecoder().decode(QuestionSet.self, from: data) }
}

@Test func theAppNeverShowsMoreFreeRowsThanTheRuleAllows() throws {
    let question = #"{"id":"q","category":"behavioural","format":"star","prompt":"P","from":{"source":"s","note":"n"},"free":true}"#
    let wrongReply = """
    {"access":"sample","sets":[{"id":"s","scope":"hospital","hospitalId":"h","title":"T","generatedOn":"2026-12-01","sources":[],
      "total":6,"locked":[{"category":"behavioural","count":2}],"free":[\(question),\(question),\(question),\(question)]}]}
    """
    guard case .sample(let sets) = try JSONDecoder().decode(QuestionsReply.self, from: Data(wrongReply.utf8)) else {
        Issue.record("expected the sample view")
        return
    }
    #expect(sets[0].free.count == 4 && sets[0].shownFree.count == 2 && sets[0].lockedCount == 4)
}
