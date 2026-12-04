import Foundation
import Testing
@testable import ExternInsider

/// App Review (2.1) must never meet an email form that cannot work. The three signup forms (home card, Alerts, the
/// notification screen) all show only when `emailSignupOpen` is true. It needs the website's accounts to be open
/// (the signup API is off until then) and a real postal address in the contract.
@MainActor
private func makeApp(account: FakeAccount) throws -> AppModel {
    let defaults = try #require(UserDefaults(suiteName: "email-gate-\(UUID().uuidString)"))
    return AppModel(Services(
        pass: FakePassStore(.notPurchased), account: account,
        feed: FixtureFeedClient(.v31, today: "2026-12-02"), questions: FakeQuestionsClient(),
        push: FakePush(.allowed), analytics: NoopAnalytics(), clock: .system, defaults: defaults
    ))
}

@MainActor
@Test func noEmailSignupShowsInTheShippedConfiguration() throws {
    #expect(!Contract.shared.auth.webAccountsOpen, "the signup API is off in this build")
    let app = try makeApp(account: FakeAccount(.none))
    #expect(!app.account.isAvailable)
    #expect(!app.emailSignupOpen, "no signup form while the API is off")
}

@MainActor
@Test func emailSignupStaysHiddenWhileThePostalAddressIsPending() throws {
    #expect(Contract.shared.address.pending, "the postal address is still a placeholder")
    let app = try makeApp(account: FakeAccount(.none, available: true))
    #expect(app.account.isAvailable)
    #expect(!app.emailSignupOpen, "a signup form must show the sender's address, so it stays hidden")
}
