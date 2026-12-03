import Foundation
import Observation

/// Where a saved posting is in the student's own tracker. Saved and applied are free. The rest are part of the pass.
nonisolated enum TrackerStage: String, CaseIterable, Sendable {
    case saved, applied, interview, offer

    var needsPass: Bool { self == .interview || self == .offer }
}

/// What the student keeps on this phone: saved postings, tracker stages and alert choices.
/// UserDefaults only. Nothing here leaves the device.
@Observable
final class SavedStore {
    private enum Key {
        static let saved = "ei.saved.ids"
        static let stages = "ei.saved.stages"
        static let visitDay = "ei.visit.day"
        static let previousVisitDay = "ei.visit.previous"
        static let emailCardDismissed = "ei.home.emailCardDismissed"
        static let primingShown = "ei.alerts.primingShown"
        static let pushWanted = "ei.alerts.pushWanted"
        static let closingReminders = "ei.alerts.closing"
        static let productNews = "ei.alerts.news"
        static let dailyRoundup = "ei.alerts.daily"
        static let alertHospitals = "ei.alerts.hospitals"
        static let reminders = "ei.alerts.reminders"
    }

    @ObservationIgnored private let defaults: UserDefaults

    /// Posting ids in the order they were saved.
    private(set) var savedIDs: [String]
    private(set) var stages: [String: TrackerStage]
    /// The last day the app was opened before today. nil on the first day of use.
    private(set) var previousVisitDay: String?
    /// The email signup card on the home screen is shown until it is closed or used.
    var emailCardDismissed: Bool { didSet { defaults.set(emailCardDismissed, forKey: Key.emailCardDismissed) } }
    /// The notification priming screen appears once, after the first save.
    var primingShown: Bool { didSet { defaults.set(primingShown, forKey: Key.primingShown) } }
    /// The student's own push switch in Alerts. iOS permission is separate.
    var pushWanted: Bool { didSet { defaults.set(pushWanted, forKey: Key.pushWanted) } }
    /// "Closing reminders" in Alerts: the day-before reminder for every saved posting. On by default.
    var closingReminders: Bool { didSet { defaults.set(closingReminders, forKey: Key.closingReminders) } }
    /// "Product news" in Alerts. Off by default.
    var productNews: Bool { didSet { defaults.set(productNews, forKey: Key.productNews) } }
    /// Timing in Alerts: true is the daily roundup, false the weekly one.
    var dailyRoundup: Bool { didSet { defaults.set(dailyRoundup, forKey: Key.dailyRoundup) } }
    /// Hospital ids chosen in Alerts. nil until the student picks: the screen then shows its default pick.
    var alertHospitals: [String]? { didSet { defaults.set(alertHospitals, forKey: Key.alertHospitals) } }
    /// Posting ids that have a day-before reminder scheduled on this phone.
    private(set) var reminderIDs: [String]

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        savedIDs = defaults.stringArray(forKey: Key.saved) ?? []
        let raw = defaults.dictionary(forKey: Key.stages) as? [String: String] ?? [:]
        stages = raw.compactMapValues(TrackerStage.init(rawValue:))
        previousVisitDay = defaults.string(forKey: Key.previousVisitDay)
        emailCardDismissed = defaults.bool(forKey: Key.emailCardDismissed)
        primingShown = defaults.bool(forKey: Key.primingShown)
        pushWanted = defaults.object(forKey: Key.pushWanted) as? Bool ?? true
        closingReminders = defaults.object(forKey: Key.closingReminders) as? Bool ?? true
        productNews = defaults.bool(forKey: Key.productNews)
        dailyRoundup = defaults.object(forKey: Key.dailyRoundup) as? Bool ?? true
        alertHospitals = defaults.stringArray(forKey: Key.alertHospitals)
        reminderIDs = defaults.stringArray(forKey: Key.reminders) ?? []
    }

    func isSaved(_ id: String) -> Bool { savedIDs.contains(id) }

    func hasReminder(_ id: String) -> Bool { reminderIDs.contains(id) }

    func setReminder(_ id: String, on: Bool) {
        reminderIDs.removeAll { $0 == id }
        if on { reminderIDs.append(id) }
        defaults.set(reminderIDs, forKey: Key.reminders)
    }

    /// Adds or removes one hospital from the alert choice. `current` is the pick shown before the first change.
    func toggleAlertHospital(_ id: String, current: [String]) {
        var ids = alertHospitals ?? current
        if ids.contains(id) { ids.removeAll { $0 == id } } else { ids.append(id) }
        alertHospitals = ids
    }

    func stage(_ id: String) -> TrackerStage? {
        isSaved(id) ? stages[id] ?? .saved : nil
    }

    /// Saves or removes a posting. Returns true when it is now saved.
    @discardableResult
    func toggle(_ id: String) -> Bool {
        if isSaved(id) {
            savedIDs.removeAll { $0 == id }
            stages[id] = nil
        } else {
            savedIDs.append(id)
            stages[id] = .saved
        }
        persist()
        return isSaved(id)
    }

    func setStage(_ stage: TrackerStage, for id: String) {
        guard isSaved(id) else { return }
        stages[id] = stage
        persist()
    }

    /// Call once per launch. Keeps the last earlier visit day so the home screen can say "New since".
    func recordVisit(today: String) {
        let last = defaults.string(forKey: Key.visitDay)
        guard last != today else { return }
        if let last, last < today { setPreviousVisit(last) }
        defaults.set(today, forKey: Key.visitDay)
    }

    func setPreviousVisit(_ day: String?) {
        previousVisitDay = day
        defaults.set(day, forKey: Key.previousVisitDay)
    }

    private func persist() {
        defaults.set(savedIDs, forKey: Key.saved)
        defaults.set(stages.mapValues(\.rawValue), forKey: Key.stages)
    }

    /// Removes everything this app keeps in UserDefaults.
    nonisolated static func reset(_ defaults: UserDefaults = .standard) {
        if let name = Bundle.main.bundleIdentifier { defaults.removePersistentDomain(forName: name) }
    }
}
