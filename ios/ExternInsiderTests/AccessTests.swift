import Foundation
import Testing
@testable import ExternInsider

/// Full sets are for a pass holder. Sets loaded earlier in a session must not stay on screen once the pass is off.
@MainActor
@Test func fullSetsAreHiddenOnceThePassIsOff() async throws {
    let account = FakeAccount(.signedIn, available: true)
    let defaults = try #require(UserDefaults(suiteName: "access-tests-\(UUID().uuidString)"))
    let app = AppModel(Services(
        pass: FakePassStore(.notPurchased), account: account,
        feed: FixtureFeedClient(.v31, today: "2026-12-02"), questions: FakeQuestionsClient(),
        push: FakePush(.allowed), analytics: NoopAnalytics(), clock: .system, defaults: defaults
    ))

    await app.refreshEntitlement()
    #expect(app.hasPass, "a web pass on the signed-in email is active")
    let id = try #require(app.fullSets.first?.id, "the full sets were loaded for the pass holder")
    #expect(app.fullSet(id) != nil)

    await account.signOut()
    await app.refreshEntitlement()
    #expect(!app.hasPass, "signed out, with no Apple purchase, there is no pass")
    #expect(app.fullSet(id) == nil, "a full set loaded before sign-out is no longer served")
}
