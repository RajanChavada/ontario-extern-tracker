import Foundation
import Observation

/// The four tabs: Openings, Saved, Alerts, More.
nonisolated enum AppTab: String, CaseIterable, Hashable, Sendable {
    case openings, saved, alerts, more

    /// The first screen of the tab.
    var root: Route {
        switch self {
        case .openings: .home
        case .saved: .saved
        case .alerts: .alerts
        case .more: .settings
        }
    }
}

/// Which practice questions to open: the set for one posting, the hospital-wide set, or one general set by id.
nonisolated enum QuestionsTarget: Hashable, Sendable {
    case posting(id: String)
    case hospital(id: String)
    case set(id: String)
}

/// Every screen of the app. This is the only route type.
/// Where several frames are states of one screen, they share one case and the view picks the state.
/// The frame ids each case covers are listed beside it ("screen-" left off).
nonisolated enum Route: Hashable, Sendable {
    // The first screen of each tab.
    /// home, home-first-run, home-stale, home-empty
    case home
    /// saved-tracker
    case saved
    /// alerts-settings, alerts-settings-off, alerts-settings-denied
    case alerts
    /// settings
    case settings

    // Pushed screens.
    /// onboarding
    case onboarding
    /// posting-detail, posting-detail-talent-pool, posting-detail-closed
    case posting(id: String)
    /// notification-priming. Shown once, after the first save.
    case notificationPriming(savedPostingID: String?)
    /// email-confirm
    case emailConfirm(email: String)
    /// questions-free-sample, questions-locked (the same screen scrolled to the locked rows), questions-not-generated
    case questions(QuestionsTarget, startAtLocked: Bool)
    /// practice-set
    case practiceSet(setID: String)
    /// practice-sets: the general sets, for every posting, and the guide
    case practiceSets
    /// guide: the interview guide, part of the pass
    case guide
    /// paywall, paywall-loading, paywall-unavailable, paywall-pending, paywall-restore-none, paywall-restore-success.
    /// Always pushed, never a sheet, never the first screen. apple-purchase-sheet is Apple's own sheet over this screen.
    case pass(from: PassEntry)
    /// purchase-success
    case purchaseSuccess
    /// add-email
    case addEmail
    /// sign-in-code
    case signInCode(email: String?)

    /// The tab this route is the first screen of, if any.
    var rootTab: AppTab? {
        AppTab.allCases.first { $0.root == self }
    }
}

/// Where the student is: the selected tab and one stack of pushed screens per tab.
@Observable
final class Router {
    var tab: AppTab = .openings
    private var paths: [AppTab: [Route]] = [:]

    func path(_ tab: AppTab) -> [Route] { paths[tab] ?? [] }

    func setPath(_ path: [Route], for tab: AppTab) { paths[tab] = path }

    /// True when the selected tab shows its first screen, which is when the tab bar is visible.
    var isAtRoot: Bool { path(tab).isEmpty }

    /// Pushes a screen on the selected tab. A tab's first screen switches to that tab instead.
    func push(_ route: Route) {
        if let rootTab = route.rootTab {
            tab = rootTab
            paths[rootTab] = []
        } else {
            paths[tab, default: []].append(route)
        }
    }

    func pop() {
        guard !path(tab).isEmpty else { return }
        paths[tab]?.removeLast()
    }

    func popToRoot() {
        paths[tab] = []
    }

    /// Replaces the whole stack of a tab and selects it.
    func open(_ path: [Route], in tab: AppTab) {
        self.tab = tab
        paths[tab] = path.filter { $0.rootTab == nil }
    }
}
