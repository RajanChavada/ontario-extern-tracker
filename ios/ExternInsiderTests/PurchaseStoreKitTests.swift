import Foundation
import StoreKitTest
import Testing
@testable import ExternInsider

/// The StoreKit test server is one shared process, and a test that turns on failing transactions would fail a purchase
/// in a test running beside it. Every test that talks to StoreKit lives in this suite, which runs one test at a time.
@MainActor
@Suite(.serialized) struct StoreKitPurchaseTests {
    /// Buying with StoreKit (the Products.storekit test file) opens every bundled set and the guide, with no server.
    @MainActor
    @Test func anAppStorePurchaseOpensTheBundledSetsAndGuideWithNoServer() async throws {
        let session = try SKTestSession(configurationFileNamed: "Products")
        session.disableDialogs = true
        session.clearTransactions()
        defer { session.clearTransactions() }

        let store = StoreKitPassStore()
        let defaults = try #require(UserDefaults(suiteName: "pass-content-tests-\(UUID().uuidString)"))
        let app = AppModel(Services(
            pass: store, account: FakeAccount(.none, available: false),
            feed: FixtureFeedClient(.v31, today: "2026-12-02"), questions: QuestionsClient(base: nil),
            push: FakePush(.allowed), analytics: NoopAnalytics(), clock: .system, defaults: defaults
        ))
        await store.reload()
        let id = try #require(app.generalSets.first?.id, "the general sets show without a pass")
        #expect(!app.hasPass)
        #expect(app.fullSet(id) == nil, "no full set without the pass")
        #expect(app.guide == nil, "no guide without the pass")

        #expect(await app.buyPass(from: .lockedRow) == .purchased)
        #expect(app.hasPass)
        let set = try #require(app.fullSet(id), "the purchase opens the full set")
        #expect(set.questions.count == app.generalSets.first?.total)
        #expect(app.guide != nil, "the purchase opens the guide")
        #expect(!app.account.isAvailable, "nothing here needed an account or the server")
    }

    /// With the real StoreKit store (Products.storekit), a purchase that fails says so: Buy returns the App Store's
    /// reason and the app shows the "did not go through" alert. Build 2 swallowed this and showed nothing.
    @MainActor
    @Test func aFailingStoreKitPurchaseReturnsItsReasonAndShowsTheAlert() async throws {
        let session = try SKTestSession(configurationFileNamed: "Products")
        session.disableDialogs = true
        session.clearTransactions()
        session.failTransactionsEnabled = true
        session.failureError = .unknown
        defer {
            session.failTransactionsEnabled = false
            session.clearTransactions()
        }

        let store = StoreKitPassStore()
        let defaults = try #require(UserDefaults(suiteName: "purchase-storekit-\(UUID().uuidString)"))
        let app = AppModel(Services(
            pass: store, account: FakeAccount(.none, available: false),
            feed: FixtureFeedClient(.v31, today: "2026-12-02"), questions: QuestionsClient(base: nil),
            push: FakePush(.allowed), analytics: NoopAnalytics(), clock: .system, defaults: defaults
        ))
        await store.reload()

        let outcome = await app.buyPass(from: .lockedRow)
        guard case .failed(.store(let reason)) = outcome else {
            Issue.record("expected a store failure, got \(outcome)")
            return
        }
        #expect(!reason.isEmpty)
        #expect(app.purchaseFeedback == .buyFailed(.store(reason)))
        #expect(!app.hasPass)
        #expect(!app.buying)
    }
}
