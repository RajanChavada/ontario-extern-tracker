import Foundation

/// What a posting is today. The feed is frozen at build time, so both clients apply the same rules on every
/// render (architecture 5.3). The cases in shared/fixtures/feed-rules.json pin this port to the JavaScript rule.
nonisolated struct DisplayState: Equatable, Sendable {
    let status: PostingStatus
    /// The hospital has not been checked recently enough. Show the stale banner and hide day counts.
    let stale: Bool
    /// Days until the closing date. nil when stale, not open, or no closing date. 0 means it closes today.
    let daysLeft: Int?
    /// Open, with a closing date and no closing time: say "Time not stated", never invent one.
    let showTimeNotStated: Bool
}

nonisolated enum FeedRules {
    /// Rule order: 1. link not https, or last check older than `staleAfterDays`: unconfirmed.
    /// 2. closing date before today: closed. 3. the feed's own status.
    static func displayState(_ posting: Posting, hospital: Hospital, today: String, staleAfterDays: Int) -> DisplayState {
        let age = DateText.daysBetween(posting.lastChecked.day, today)
        let status: PostingStatus
        if posting.sourceLink == nil || age == nil || age! > staleAfterDays {
            status = .unconfirmed
        } else if let closesOn = posting.closesOn, let past = DateText.daysBetween(closesOn, today), past > 0 {
            status = .closed
        } else {
            status = posting.status
        }

        let sinceFresh = DateText.daysBetween(hospital.freshUntil.day, today)
        let stale = sinceFresh == nil || sinceFresh! > 0
        let open = status == .open
        let daysLeft = open && !stale ? posting.closesOn.flatMap { DateText.daysBetween(today, $0) } : nil
        return DisplayState(
            status: status,
            stale: stale,
            daysLeft: daysLeft,
            showTimeNotStated: open && posting.closesOn != nil && posting.closesAt == nil
        )
    }
}
