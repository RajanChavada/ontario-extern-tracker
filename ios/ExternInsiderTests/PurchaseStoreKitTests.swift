import Foundation
import StoreKitTest
import Testing
@testable import ExternInsider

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
