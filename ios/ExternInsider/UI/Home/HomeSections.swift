import Foundation

/// The home screen's copy, from "app.home" in the contract.
nonisolated struct HomeCopy: Decodable, Sendable {
    let checkedAll, checkedOthers, checkedOldest, whenToday, whenSince, staleManyTitle, newSince: String
    let newPostings, newPools: [String]
    let closingSoon, closingSoonNote, openPostings, openPostingsNote, talentPools: String
    let recentlyClosed, recentlyClosedLink, recentlyClosedNote, closedOn, closesToday, daysLeft, dayLeft: String
    let emptyTitle, emptyButton, emptyNote, chipAll, chipNew, chipClosing, chipPools, privacyPolicy: String
    /// A posting counts as closing soon when it closes within this many days.
    let closingSoonDays: Int
    /// How far back the "Recently closed" list goes.
    let recentlyClosedDays: Int
    /// On the first day of use there is no earlier visit, so "new" means first seen within this many days.
    let newDays: Int

    static let shared = Contract.appCopy(HomeCopy.self, "home")
}

/// One posting as the home screen lists it.
nonisolated struct HomeItem: Identifiable, Equatable, Sendable {
    let posting: Posting
    let hospital: Hospital
    let state: DisplayState
    let isNew: Bool
    let isClosingSoon: Bool

    var id: String { posting.id }
    var isPool: Bool { posting.type == .talentPool }
}

/// What the home screen shows, worked out from the feed, today's date and the student's last visit.
/// Pure: the same inputs always give the same lists.
nonisolated struct HomeSections: Equatable, Sendable {
    /// The student has opened the app on an earlier day. The list then leads with what is new since that day.
    let previousVisit: String?
    let hospitalCount: Int
    /// Hospitals past their fresh-until day. They get the stale banner and no day counts.
    let staleHospitals: [Hospital]
    /// The oldest check among the hospitals that are not stale.
    let oldestFreshCheck: FeedDate?
    /// Every posting that is open today, soonest closing first, postings with no date last.
    let open: [HomeItem]
    let unconfirmed: [HomeItem]
    /// Closed within the last `recentlyClosedDays`, most recent first.
    let recentlyClosed: [HomeItem]

    init(feed: Feed, today: String, previousVisit: String?, copy: HomeCopy = .shared) {
        self.previousVisit = previousVisit
        hospitalCount = feed.hospitals.count
        staleHospitals = feed.hospitals.filter { (DateText.daysBetween($0.freshUntil.day, today) ?? 1) > 0 }
        let staleIDs = Set(staleHospitals.map(\.id))
        oldestFreshCheck = feed.hospitals.filter { !staleIDs.contains($0.id) }.map(\.lastChecked)
            .min { ($0.day, $0.time ?? "") < ($1.day, $1.time ?? "") }

        let items: [HomeItem] = feed.postings.compactMap { posting in
            guard let hospital = feed.hospital(posting.hospitalId) else { return nil }
            let state = FeedRules.displayState(posting, hospital: hospital, today: today, staleAfterDays: feed.staleAfterDays)
            let isNew: Bool
            if let seen = posting.firstSeen, DateText.isDay(seen) {
                if let previousVisit {
                    isNew = seen > previousVisit
                } else {
                    isNew = (DateText.daysBetween(seen, today) ?? .max) <= copy.newDays
                }
            } else {
                isNew = false
            }
            let soon = state.daysLeft.map { (0...copy.closingSoonDays).contains($0) } ?? false
            return HomeItem(posting: posting, hospital: hospital, state: state, isNew: isNew, isClosingSoon: soon)
        }

        open = items.filter { $0.state.status == .open }.sorted(by: HomeSections.soonestFirst)
        unconfirmed = items.filter { $0.state.status == .unconfirmed }
        recentlyClosed = items.filter { item in
            guard item.state.status == .closed, let closed = item.posting.closesOn,
                  let ago = DateText.daysBetween(closed, today) else { return false }
            return (0...copy.recentlyClosedDays).contains(ago)
        }.sorted { ($0.posting.closesOn ?? "") > ($1.posting.closesOn ?? "") }
    }

    private static func soonestFirst(_ a: HomeItem, _ b: HomeItem) -> Bool {
        switch (a.posting.closesOn, b.posting.closesOn) {
        case let (x?, y?) where x != y: return x < y
        case (_?, nil): return true
        case (nil, _?): return false
        default: return a.hospital.name < b.hospital.name
        }
    }

    var isReturning: Bool { previousVisit != nil }
    var vacancies: [HomeItem] { open.filter { !$0.isPool } }
    var pools: [HomeItem] { open.filter(\.isPool) }

    /// New since the last visit: postings before talent pools, then newest first, then by hospital name.
    var newItems: [HomeItem] {
        open.filter(\.isNew).sorted { a, b in
            if a.isPool != b.isPool { return !a.isPool }
            let (seenA, seenB) = (a.posting.firstSeen ?? "", b.posting.firstSeen ?? "")
            if seenA != seenB { return seenA > seenB }
            return a.hospital.name < b.hospital.name
        }
    }

    var closingSoon: [HomeItem] { open.filter(\.isClosingSoon) }

    /// A talent pool is counted on its own and never as a new posting.
    var newPostingCount: Int { open.filter { $0.isNew && !$0.isPool }.count }
    var newPoolCount: Int { open.filter { $0.isNew && $0.isPool }.count }
}
