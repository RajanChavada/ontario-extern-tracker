import Foundation
import UserNotifications

nonisolated enum PushStatus: Equatable, Sendable {
    case undetermined, allowed, denied

    init(_ status: UNAuthorizationStatus) {
        switch status {
        case .authorized, .provisional, .ephemeral: self = .allowed
        case .denied: self = .denied
        case .notDetermined: self = .undetermined
        @unknown default: self = .undetermined
        }
    }
}

/// A local reminder: the day before a saved posting closes.
nonisolated struct Reminder: Equatable, Sendable {
    /// The posting id. Scheduling again with the same id replaces the reminder.
    let id: String
    let title: String
    let body: String
    /// When to show it, as calendar parts in Ontario time.
    let when: DateComponents
}

/// Notification permission and local reminders. The app never asks on first launch:
/// the priming screen comes after the first save, and iOS asks only after the student says yes there.
@MainActor protocol PushAuthorizing: AnyObject {
    func status() async -> PushStatus
    /// Shows the iOS permission prompt when it has not been answered yet.
    func request() async -> PushStatus
    func schedule(_ reminder: Reminder) async
    func cancel(id: String)
}

final class SystemPush: PushAuthorizing {
    func status() async -> PushStatus {
        await withCheckedContinuation { continuation in
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                continuation.resume(returning: PushStatus(settings.authorizationStatus))
            }
        }
    }

    func request() async -> PushStatus {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        return await status()
    }

    func schedule(_ reminder: Reminder) async {
        let content = UNMutableNotificationContent()
        content.title = reminder.title
        content.body = reminder.body
        content.sound = .default
        let trigger = UNCalendarNotificationTrigger(dateMatching: reminder.when, repeats: false)
        let request = UNNotificationRequest(identifier: reminder.id, content: content, trigger: trigger)
        try? await UNUserNotificationCenter.current().add(request)
    }

    func cancel(id: String) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
    }
}

#if DEBUG
/// Fixed permission for tests and demo launches (-EIPush). Debug builds only. No iOS prompt is ever shown.
final class FakePush: PushAuthorizing {
    private(set) var current: PushStatus
    private(set) var scheduled: [Reminder] = []

    init(_ status: PushStatus) {
        current = status
    }

    func status() async -> PushStatus { current }

    /// Stands in for the student tapping Allow.
    func request() async -> PushStatus {
        if current == .undetermined { current = .allowed }
        return current
    }

    func schedule(_ reminder: Reminder) async {
        scheduled.removeAll { $0.id == reminder.id }
        scheduled.append(reminder)
    }

    func cancel(id: String) {
        scheduled.removeAll { $0.id == id }
    }
}
#endif
