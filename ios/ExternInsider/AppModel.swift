import Foundation
import Observation

/// The services the app runs on. The live set talks to StoreKit, the network and iOS.
/// Tests and demo launches pass fakes.
struct Services {
    var pass: any PassPurchasing
    var account: any AccountServing
    var feed: any FeedLoading
    var questions: any QuestionsServing
    var push: any PushAuthorizing
    var analytics: any Analytics
    var clock: AppClock
    var defaults: UserDefaults

    static func live() -> Services {
        Services(
            pass: StoreKitPassStore(), account: AccountClient(), feed: FeedClient(), questions: QuestionsClient(),
            push: SystemPush(), analytics: NoopAnalytics(), clock: .system, defaults: .standard
        )
    }
}

/// The app's state. It owns the services, the feed, the pass state, the saved postings and the router.
/// Views read from here and never from a service's storage directly, except the pass store's price.
@Observable
final class AppModel {
    let pass: any PassPurchasing
    let account: any AccountServing
    let push: any PushAuthorizing
    let analytics: any Analytics
    let clock: AppClock
    let saved: SavedStore
    let router = Router()
    @ObservationIgnored private let feedClient: any FeedLoading
    @ObservationIgnored private let questionsClient: any QuestionsServing
    @ObservationIgnored private var started = false

    private(set) var feed: Feed
    /// The result of the last refresh. `.failed` means the list on screen may be out of date.
    private(set) var feedRefresh: FeedRefresh?
    /// What the server says about the signed-in email.
    private(set) var server: ServerState
    private(set) var accountEmail: String?
    private(set) var pushStatus: PushStatus = .undetermined
    /// Free questions and locked counts for every set the app knows.
    private(set) var publicSets: [PublicSet]
    /// Full sets. Empty until the pass is active and they have been loaded.
    private(set) var fullSets: [QuestionSet] = []
    /// The answer to the last "Restore Purchases" on the pass screen.
    var lastRestore: RestoreOutcome?
    /// True while the App Store purchase sheet is up. The Buy button shows progress and cannot be tapped twice.
    private(set) var buying = false
    /// True while Restore Purchases asks the App Store.
    private(set) var restoring = false
    /// The alert to show after Buy or Restore Purchases. The root view shows it and clears it.
    var purchaseFeedback: PurchaseFeedback?

    init(_ services: Services) {
        pass = services.pass
        account = services.account
        push = services.push
        analytics = services.analytics
        clock = services.clock
        saved = SavedStore(defaults: services.defaults)
        feedClient = services.feed
        questionsClient = services.questions
        feed = services.feed.stored()
        publicSets = services.questions.publicSets()
        server = services.account.hasSession ? .unknown : .signedOut
    }

    // MARK: Derived state

    /// The one pass state every view reads. It comes from the pure reducer.
    var passState: PassState { Entitlement.passState(store: pass.state, server: server) }
    var hasPass: Bool { passState.isActive }

    /// Today's calendar date in Ontario.
    var today: String { clock.today }

    /// What a posting is today, by the shared display rules. nil when its hospital is missing from the feed.
    func displayState(_ posting: Posting) -> DisplayState? {
        feed.hospital(posting.hospitalId).map {
            FeedRules.displayState(posting, hospital: $0, today: today, staleAfterDays: feed.staleAfterDays)
        }
    }

    /// The public view of the set for a posting or a hospital. nil means "not generated yet".
    func publicSet(for target: QuestionsTarget) -> PublicSet? {
        switch target {
        case .posting(let id): publicSets.first { $0.info.scope == .posting(id: id) }
        case .hospital(let id): publicSets.first { $0.info.scope == .hospital && $0.info.hospitalId == id }
        case .set(let id): publicSets.first { $0.id == id }
        }
    }

    /// The general sets: practice for every posting, in the bundled index's order.
    var generalSets: [PublicSet] { publicSets.filter { $0.info.scope == .general && $0.isShowable } }

    /// nil once the pass is off (refund, sign-out, account deleted), even for a set loaded earlier in this session.
    /// Falls back to the sets bundled in the app, so a pass bought in the App Store opens them with no server.
    func fullSet(_ id: String) -> QuestionSet? {
        guard hasPass else { return nil }
        return fullSets.first { $0.id == id } ?? questionsClient.bundled()?.sets.first { $0.id == id }
    }

    /// Email signup forms show only once web accounts are open and the full postal address is in the contract,
    /// because every signup form must show the sender's mailing address.
    var emailSignupOpen: Bool { account.isAvailable && !Contract.shared.address.pending }

    /// The interview guide. nil without an active pass.
    var guide: InterviewGuide? { hasPass ? questionsClient.bundled()?.guide : nil }

    // MARK: Start and refresh

    /// Runs once, when the first screen appears. It never shows a permission prompt.
    func start() async {
        guard !started else { return }
        started = true
        saved.recordVisit(today: today)
        pass.onEntitlementChange = { [weak self] in await self?.entitlementChanged() }
        pass.start()
        pushStatus = await push.status()
        await refreshFeed()
        await remindAllSaved()
        await refreshEntitlement()
    }

    func refreshFeed() async {
        let result = await feedClient.refresh()
        feedRefresh = result
        if case .updated(let newer) = result { feed = newer }
    }

    /// Asks the server about the signed-in email, and about this Apple purchase when there is one.
    func refreshEntitlement() async {
        guard account.isAvailable, account.hasSession || pass.signedTransaction != nil else {
            server = .signedOut
            accountEmail = nil
            return
        }
        guard let reply = try? await account.entitlement(appleTransaction: pass.signedTransaction) else {
            if server == .unknown { server = account.hasSession ? .noPass : .signedOut }
            return
        }
        server = ServerState(reply)
        accountEmail = reply.signedIn ? reply.email : nil
        if hasPass { await loadFullSets() }
    }

    func refreshPushStatus() async {
        pushStatus = await push.status()
    }

    /// Loads the full sets. Call only when the pass is active.
    func loadFullSets() async {
        guard hasPass, let sets = await questionsClient.fullSets(appleTransaction: pass.signedTransaction) else { return }
        fullSets = sets
    }

    // MARK: Actions

    /// Saves or removes a posting. The first save ever opens the notification priming screen, once.
    func toggleSaved(_ postingID: String) {
        let nowSaved = saved.toggle(postingID)
        if nowSaved, !saved.primingShown, pushStatus == .undetermined {
            saved.primingShown = true
            router.push(.notificationPriming(savedPostingID: postingID))
        }
        Task { await setReminder(postingID, on: nowSaved && saved.closingReminders) }
    }

    /// Asks iOS for notification permission. Only the priming screen and Alerts call this.
    /// A yes schedules the day-before reminder for every posting saved so far.
    func requestPush() async {
        pushStatus = await push.request()
        await remindAllSaved()
    }

    // MARK: Reminders

    /// The day-before reminder for a posting: 9 a.m. Ontario time on the day before it closes.
    /// nil when the posting has no closing date or that moment has passed.
    func reminder(for posting: Posting) -> Reminder? {
        guard let closesOn = posting.closesOn, let zone = TimeZone(identifier: "America/Toronto") else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let parts = closesOn.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3,
              let closing = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 9)),
              let fire = calendar.date(byAdding: .day, value: -1, to: closing), fire > clock.now() else { return nil }
        var when = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
        when.timeZone = zone
        let hospital = feed.hospital(posting.hospitalId)?.name ?? ""
        return Reminder(id: posting.id, title: posting.title, body: "\(hospital) · closes tomorrow", when: when)
    }

    /// Turns one posting's day-before reminder on or off. `askIOS` shows the iOS prompt first when it was never answered.
    /// Nothing is scheduled while iOS says no; the switch then stays off.
    func setReminder(_ postingID: String, on: Bool, askIOS: Bool = false) async {
        guard on else {
            push.cancel(id: postingID)
            saved.setReminder(postingID, on: false)
            return
        }
        if askIOS, pushStatus == .undetermined { pushStatus = await push.request() }
        guard pushStatus == .allowed,
              let posting = feed.postings.first(where: { $0.id == postingID }),
              let reminder = reminder(for: posting) else { return }
        await push.schedule(reminder)
        saved.setReminder(postingID, on: true)
    }

    /// "Closing reminders" on: every saved posting gets its reminder. Off: none keeps one.
    func setClosingReminders(_ on: Bool) async {
        saved.closingReminders = on
        if on {
            await remindAllSaved()
        } else {
            for id in saved.reminderIDs { await setReminder(id, on: false) }
        }
    }

    private func remindAllSaved() async {
        guard saved.closingReminders, pushStatus == .allowed else { return }
        for id in saved.savedIDs where !saved.hasReminder(id) { await setReminder(id, on: true) }
    }

    func buyPass(from entry: PassEntry?) async -> BuyOutcome {
        guard !buying else { return .cancelled }
        buying = true
        defer { buying = false }
        analytics.track(.purchaseStarted, from: entry)
        let outcome = await pass.buy()
        switch outcome {
        case .purchased:
            analytics.track(.purchaseCompleted, from: entry)
            await loadFullSets()
        case .cancelled: analytics.track(.purchaseCancelled, from: entry)
        case .failed: analytics.track(.purchaseFailed, from: entry)
        case .pending: break
        }
        purchaseFeedback = PurchaseFeedback.after(outcome)
        return outcome
    }

    /// Restore Purchases. `announce` shows the result as an alert; demo launches seed a frame without one.
    @discardableResult
    func restorePass(announce: Bool = true) async -> RestoreOutcome {
        guard !restoring else { return lastRestore ?? .none }
        restoring = true
        defer { restoring = false }
        let outcome = await pass.restore()
        lastRestore = outcome
        if outcome == .found {
            analytics.track(.purchaseRestored, from: nil)
            await loadFullSets()
        }
        if announce { purchaseFeedback = PurchaseFeedback.after(outcome) }
        return outcome
    }

    /// A purchase or refund that StoreKit reported outside Buy (Transaction.updates).
    func entitlementChanged() async {
        if hasPass { await loadFullSets() } else { fullSets = [] }
        await refreshEntitlement()
    }
}
