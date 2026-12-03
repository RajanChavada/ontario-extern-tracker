import Foundation
import Testing
@testable import ExternInsider

/// The Alerts choices and the day-before reminders (open item O-021).

private func freshDefaults() throws -> UserDefaults {
    try #require(UserDefaults(suiteName: "alerts-tests-\(UUID().uuidString)"))
}

private func ontario(_ text: String) throws -> Date {
    try #require(ISO8601DateFormatter().date(from: text))
}

@MainActor
private func makeApp(push: FakePush, defaults: UserDefaults, now: Date) -> AppModel {
    AppModel(Services(
        pass: FakePassStore(.notPurchased), account: FakeAccount(.none),
        feed: FixtureFeedClient(.v31, today: "2026-12-02"), questions: FakeQuestionsClient(),
        push: push, analytics: NoopAnalytics(), clock: .fixed(now), defaults: defaults
    ))
}

@Test func alertChoicesSurviveARelaunch() throws {
    let defaults = try freshDefaults()
    let first = SavedStore(defaults: defaults)
    #expect(first.closingReminders, "closing reminders start on")
    #expect(!first.productNews, "product news starts off")
    #expect(first.dailyRoundup, "the daily roundup is the default timing")
    #expect(first.alertHospitals == nil, "no hospital pick until the student makes one")

    first.closingReminders = false
    first.productNews = true
    first.dailyRoundup = false
    first.toggleAlertHospital("cheo", current: ["mackenzie-health", "sickkids"])
    first.toggleAlertHospital("sickkids", current: [])
    first.setReminder("sunnybrook", on: true)

    let second = SavedStore(defaults: defaults)
    #expect(!second.closingReminders)
    #expect(second.productNews)
    #expect(!second.dailyRoundup)
    #expect(second.alertHospitals == ["mackenzie-health", "cheo"], "the first change starts from the shown pick")
    #expect(second.hasReminder("sunnybrook"))
}

@MainActor
@Test func savingAPostingSchedulesItsDayBeforeReminder() async throws {
    let push = FakePush(.allowed)
    let app = makeApp(push: push, defaults: try freshDefaults(), now: try ontario("2026-12-02T09:41:00-05:00"))
    await app.refreshPushStatus()

    await app.setReminder("mackenzie-emergency", on: true)
    let reminder = try #require(push.scheduled.first)
    #expect(reminder.id == "mackenzie-emergency")
    // Closes Dec 19, so the reminder is Dec 18 at 9 a.m. in Ontario.
    #expect([reminder.when.year, reminder.when.month, reminder.when.day, reminder.when.hour] == [2026, 12, 18, 9])
    #expect(reminder.when.timeZone?.identifier == "America/Toronto")
    #expect(app.saved.hasReminder("mackenzie-emergency"))

    await app.setReminder("mackenzie-emergency", on: false)
    #expect(push.scheduled.isEmpty, "turning it off cancels it")
    #expect(!app.saved.hasReminder("mackenzie-emergency"))
}

@MainActor
@Test func noReminderWithoutPermissionADateOrAFutureTime() async throws {
    let denied = FakePush(.denied)
    let app = makeApp(push: denied, defaults: try freshDefaults(), now: try ontario("2026-12-02T09:41:00-05:00"))
    await app.refreshPushStatus()
    await app.setReminder("mackenzie-emergency", on: true, askIOS: true)
    #expect(denied.scheduled.isEmpty, "iOS said no")
    #expect(!app.saved.hasReminder("mackenzie-emergency"))

    let allowed = FakePush(.allowed)
    let late = makeApp(push: allowed, defaults: try freshDefaults(), now: try ontario("2026-12-18T10:00:00-05:00"))
    await late.refreshPushStatus()
    await late.setReminder("mackenzie-emergency", on: true)
    await late.setReminder("thp-talent-pool", on: true)
    #expect(allowed.scheduled.isEmpty, "the day before has passed, and a talent pool has no closing date")
}

@MainActor
@Test func closingRemindersSwitchCoversEverySavedPosting() async throws {
    let push = FakePush(.undetermined)
    let app = makeApp(push: push, defaults: try freshDefaults(), now: try ontario("2026-12-02T09:41:00-05:00"))
    await app.refreshPushStatus()
    app.saved.toggle("mackenzie-emergency")
    app.saved.toggle("humber-surgery")

    await app.requestPush()
    #expect(Set(push.scheduled.map(\.id)) == ["mackenzie-emergency", "humber-surgery"], "saying yes schedules every saved posting")

    await app.setClosingReminders(false)
    #expect(push.scheduled.isEmpty)
    #expect(!app.saved.closingReminders)

    await app.setClosingReminders(true)
    #expect(push.scheduled.count == 2)
}
