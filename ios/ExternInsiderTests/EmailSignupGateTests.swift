import Foundation
import Testing
@testable import ExternInsider

/// App Review (2.1) must never meet an email form that cannot work. The three signup forms (home card, Alerts, the
/// notification screen) all show only when `emailSignupOpen` is true. It needs the website's accounts to be open
/// (the signup API is off until then). The owner chose not to publish a mailing address, so none is required.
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
@Test func emailSignupOpensWithTheApiAndNeedsNoMailingAddress() throws {
    #expect(Contract.shared.address.postal.isEmpty, "no mailing address is published")
    let app = try makeApp(account: FakeAccount(.none, available: true))
    #expect(app.account.isAvailable)
    #expect(app.emailSignupOpen, "the form waits for the API, not for an address")
}

@Test func theSenderLineOmitsAnEmptyPostalAddressWithoutADanglingComma() {
    let line = Contract.shared.senderLine
    #expect(line == "\(Contract.shared.brand.sender) · \(Contract.shared.brand.contactEmail)")
    #expect(!line.contains(", ·"))
    #expect(!line.contains(",,"))
    for gone in ["Agosto", "L7A", "5B1", "postal address pending"] {
        #expect(!line.contains(gone))
    }
}
