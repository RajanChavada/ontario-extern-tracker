import Foundation

/// The six pass events. The names are listed in shared/contract.json ("analytics.events") and a test keeps them equal.
nonisolated enum PassEvent: String, CaseIterable, Sendable {
    case passViewed = "pass_viewed"
    case purchaseStarted = "purchase_started"
    case purchaseCompleted = "purchase_completed"
    case purchaseCancelled = "purchase_cancelled"
    case purchaseFailed = "purchase_failed"
    case purchaseRestored = "purchase_restored"
}

/// Where the pass screen was opened from. Same list as "analytics.passViewedFrom" in the contract.
nonisolated enum PassEntry: String, CaseIterable, Hashable, Sendable {
    case postingBlock = "posting_block"
    case lockedRow = "locked_row"
    case savedRow = "saved_row"
    case settings
    case hospitalQuestions = "hospital_questions"
    case homeCard = "home_card"
}

/// A port only. Nothing is sent anywhere in this build.
@MainActor protocol Analytics: AnyObject {
    func track(_ event: PassEvent, from entry: PassEntry?)
}

final class NoopAnalytics: Analytics {
    func track(_ event: PassEvent, from entry: PassEntry?) {}
}

#if DEBUG
/// Keeps the events in memory so a test can read them back. Debug builds only.
final class RecordingAnalytics: Analytics {
    private(set) var events: [PassEvent] = []

    func track(_ event: PassEvent, from entry: PassEntry?) {
        events.append(event)
    }
}
#endif
