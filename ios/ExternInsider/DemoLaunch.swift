#if DEBUG
import Foundation

/// Debug-only launch arguments, so each app frame opens directly with fake services.
/// Compiled out of Release builds.
///
///   -EIScreen  <frame id without "screen-">   e.g. home, paywall-pending, questions-locked
///   -EIStore   loading|unavailable|pending|notPurchased|purchased|restoreNone|restoreFound|refunded
///   -EIFeed    v31|empty|stale|offline
///   -EINow     an ISO datetime, e.g. 2026-12-02T09:41:00-05:00
///   -EIPush    undetermined|allowed|denied|off      (off: iOS allows it, the student's own switch is off)
///   -EIAccount none|signedIn|signedInNoPass|linked|linkedElsewhere
///   -EIReset   clears UserDefaults, the saved feed copy and the Keychain item before anything is read
///
/// With none of these the app runs on its live services.
enum DemoLaunch {
    /// One frame: where it opens and what it needs when the arguments do not say.
    struct Frame {
        var tab: AppTab = .openings
        var path: [Route] = []
        var store: FakePassStore.Kind = .notPurchased
        var feed: FixtureFeedClient.Kind = .v31
        var push: String = "undetermined"
        /// Saved postings, so the frame's bookmarks match the mock-up.
        var saved: [String] = []
        /// How many days ago the student last visited. nil is a first run.
        var lastVisitDaysAgo: Int?
        var restore = false
    }

    // Ids from shared/fixtures/v31-feed.json and content/questions/sample.
    private static let sunnybrook = "sunnybrook"
    private static let questions = Route.questions(.posting(id: sunnybrook), startAtLocked: false)
    private static let lockedQuestions = Route.questions(.posting(id: sunnybrook), startAtLocked: true)
    private static let paywall: [Route] = [.posting(id: sunnybrook), lockedQuestions, .pass(from: .lockedRow)]
    // A published general set from content/questions/general, bundled in every build.
    private static let generalSet = "general-behavioural-star"

    /// Every app frame. apple-purchase-sheet is Apple's own sheet, so it opens the pass screen under it.
    static let frames: [String: Frame] = [
        "home-first-run": Frame(),
        "onboarding": Frame(path: [.onboarding]),
        "home": Frame(saved: [sunnybrook], lastVisitDaysAgo: 4),
        "posting-detail": Frame(path: [.posting(id: sunnybrook)], saved: [sunnybrook], lastVisitDaysAgo: 4),
        "posting-detail-talent-pool": Frame(path: [.posting(id: "thp-talent-pool")], lastVisitDaysAgo: 4),
        "posting-detail-closed": Frame(path: [.posting(id: "sunnybrook-critical-care")], lastVisitDaysAgo: 4),
        "notification-priming": Frame(path: [.notificationPriming(savedPostingID: sunnybrook)], saved: [sunnybrook]),
        "email-confirm": Frame(path: [.emailConfirm(email: Contract.shared.email.placeholder)]),
        "alerts-settings": Frame(tab: .alerts, push: "allowed", saved: [sunnybrook], lastVisitDaysAgo: 4),
        "alerts-settings-off": Frame(tab: .alerts, push: "off", lastVisitDaysAgo: 4),
        "alerts-settings-denied": Frame(tab: .alerts, push: "denied", lastVisitDaysAgo: 4),
        "home-stale": Frame(feed: .stale, saved: [sunnybrook], lastVisitDaysAgo: 4),
        "home-empty": Frame(feed: .empty, lastVisitDaysAgo: 4),
        "saved-tracker": Frame(tab: .saved, saved: ["humber-surgery", sunnybrook, "thp-talent-pool"], lastVisitDaysAgo: 4),
        "questions-free-sample": Frame(path: [.posting(id: sunnybrook), questions]),
        "questions-locked": Frame(path: [.posting(id: sunnybrook), lockedQuestions]),
        "questions-not-generated": Frame(path: [
            .posting(id: "mackenzie-emergency"), .questions(.posting(id: "mackenzie-emergency"), startAtLocked: false),
        ]),
        "paywall": Frame(path: paywall),
        "paywall-loading": Frame(path: paywall, store: .loading),
        "paywall-unavailable": Frame(path: paywall, store: .unavailable),
        "paywall-pending": Frame(path: paywall, store: .pending),
        "paywall-restore-none": Frame(path: paywall, store: .restoreNone, restore: true),
        "paywall-restore-success": Frame(path: paywall, store: .restoreFound, restore: true),
        "apple-purchase-sheet": Frame(path: paywall),
        "purchase-success": Frame(path: [.posting(id: sunnybrook), .purchaseSuccess], store: .purchased),
        "practice-set": Frame(path: [.posting(id: sunnybrook), .practiceSet(setID: "sunnybrook-medicine")], store: .purchased),
        "practice-sets": Frame(path: [.practiceSets]),
        "questions-general": Frame(path: [.practiceSets, .questions(.set(id: generalSet), startAtLocked: false)]),
        "practice-set-general": Frame(path: [.practiceSets, .practiceSet(setID: generalSet)], store: .purchased),
        "guide": Frame(path: [.practiceSets, .guide], store: .purchased),
        "add-email": Frame(path: [.purchaseSuccess, .addEmail], store: .purchased),
        "sign-in-code": Frame(tab: .more, path: [.pass(from: .settings), .signInCode(email: Contract.shared.email.placeholder)]),
        "settings": Frame(tab: .more),
    ]

    private static let names = ["EIScreen", "EIStore", "EIFeed", "EINow", "EIPush", "EIAccount"]

    /// The half-typed code the sign-in-code frame shows, marked SAMPLE.
    static var sampleCode: String? { argument("EIScreen") == "sign-in-code" ? "482" : nil }

    /// The value after "-EIScreen" and friends. The arguments may come in any order.
    /// When one is given twice the last wins, so a frame's own "-EIFeed stale" overrides a common "-EIFeed v31".
    private static func argument(_ name: String) -> String? {
        let all = ProcessInfo.processInfo.arguments
        guard let at = all.lastIndex(of: "-" + name), at + 1 < all.count, !all[at + 1].hasPrefix("-EI") else { return nil }
        return all[at + 1]
    }

    private static func hasFlag(_ name: String) -> Bool {
        ProcessInfo.processInfo.arguments.contains("-" + name)
    }

    /// The app model for this launch: demo services when any demo argument is present, else nil (use live services).
    static func makeModel() -> AppModel? {
        if hasFlag("EIReset") {
            SavedStore.reset()
            FeedClient.clearCache()
            Keychain.save(nil)
        }
        guard names.contains(where: { argument($0) != nil }) else { return nil }

        let frame = argument("EIScreen").flatMap { frames[$0] } ?? Frame()
        let clock = argument("EINow").flatMap(date).map(AppClock.fixed) ?? .system
        let today = clock.today
        let pushName = argument("EIPush") ?? frame.push
        let pushStatus: PushStatus = pushName == "denied" ? .denied : (pushName == "undetermined" ? .undetermined : .allowed)

        let services = Services(
            pass: FakePassStore(argument("EIStore").flatMap(FakePassStore.Kind.init(rawValue:)) ?? frame.store),
            account: FakeAccount(argument("EIAccount").flatMap(FakeAccount.Kind.init(rawValue:)) ?? .none),
            feed: FixtureFeedClient(argument("EIFeed").flatMap(FixtureFeedClient.Kind.init(rawValue:)) ?? frame.feed, today: today),
            questions: FakeQuestionsClient(),
            push: FakePush(pushStatus),
            analytics: NoopAnalytics(),
            clock: clock,
            defaults: .standard
        )

        // Seed what the frame shows before the model reads it. Only a named frame seeds anything.
        if argument("EIScreen") != nil {
            let seed = SavedStore(defaults: .standard)
            frame.saved.filter { !seed.isSaved($0) }.forEach { seed.toggle($0) }
            if frame.tab == .saved { seed.setStage(.applied, for: sunnybrook) }
            seed.setPreviousVisit(frame.lastVisitDaysAgo.flatMap { DateText.addDays(today, -$0) })
            seed.emailCardDismissed = frame.lastVisitDaysAgo != nil
            seed.primingShown = !frame.saved.isEmpty
            seed.pushWanted = pushName != "off"
        }

        let app = AppModel(services)
        app.router.open(frame.path, in: frame.tab)
        if frame.restore {
            Task { await app.restorePass(announce: false) }
        }
        return app
    }

    private static func date(_ text: String) -> Date? {
        let plain = ISO8601DateFormatter()
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return plain.date(from: text) ?? fractional.date(from: text)
    }
}
#endif
