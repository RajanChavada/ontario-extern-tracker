import Foundation
import StoreKit
import Testing
@testable import ExternInsider

// Build 2 on TestFlight: Buy brought up the Apple sign-in, then nothing. A failed or cancelled purchase
// returned quietly and no screen said so. Every outcome of Buy and Restore Purchases now has an answer.

@MainActor
private func makeApp(_ kind: FakePassStore.Kind) throws -> AppModel {
    let defaults = try #require(UserDefaults(suiteName: "purchase-feedback-\(UUID().uuidString)"))
    return AppModel(Services(
        pass: FakePassStore(kind), account: FakeAccount(.none),
        feed: FixtureFeedClient(.v31, today: "2026-12-02"), questions: FakeQuestionsClient(),
        push: FakePush(.allowed), analytics: NoopAnalytics(), clock: .system, defaults: defaults
    ))
}

private let copy = Copy.block("pass")

@Test func everyBuyOutcomeButSuccessHasAnAlert() {
    #expect(PurchaseFeedback.after(BuyOutcome.purchased) == nil, "a purchase opens the success screen instead")
    #expect(PurchaseFeedback.after(BuyOutcome.pending) == .buyPending)
    #expect(PurchaseFeedback.after(BuyOutcome.cancelled) == .buyCancelled)
    #expect(PurchaseFeedback.after(BuyOutcome.failed(.unverified)) == .buyFailed(.unverified))
}

@Test func everyRestoreOutcomeHasAnAlert() {
    #expect(PurchaseFeedback.after(RestoreOutcome.found) == .restored)
    #expect(PurchaseFeedback.after(RestoreOutcome.none) == .restoreNone)
    #expect(PurchaseFeedback.after(RestoreOutcome.failed("No network.")) == .restoreFailed("No network."))
}

@Test func theAlertsSayWhatHappenedInTheContractsWords() {
    let all: [PurchaseFeedback] = [
        .buyFailed(.productNotLoaded), .buyFailed(.unverified), .buyFailed(.notActiveAfterPurchase),
        .buyFailed(.store("x")), .buyCancelled, .buyPending, .restored, .restoreNone, .restoreFailed("x"),
    ]
    for feedback in all {
        #expect(!copy[feedback.titleKey].isEmpty)
        let text = feedback.message({ copy[$0] }, webAccounts: false)
        #expect(!text.contains("{"), "\(feedback) left a hole in its message")
        #expect(text.contains("charged"), "\(feedback) must say no money moved")
    }
    #expect(copy[PurchaseFeedback.restored.titleKey] == "Pass restored")
    #expect(copy[PurchaseFeedback.restoreNone.titleKey] == "No previous purchase found on this Apple ID")
}

@Test func aStoreErrorReachesTheMessageAsASentence() {
    let text = PurchaseFeedback.buyFailed(.store("The App Store could not be reached (SKErrorDomain 2)"))
        .message({ copy[$0] }, webAccounts: false)
    #expect(text.contains("The App Store could not be reached (SKErrorDomain 2). Try again"))
    #expect(PurchaseFeedback.sentence("Done!") == "Done!")
    #expect(PurchaseFeedback.sentence("  ") == "")
}

@Test func storeKitErrorsAreNamedInPlainWords() {
    #expect(StoreKitPassStore.describe(StoreKitError.networkError(URLError(.notConnectedToInternet))).contains("could not be reached"))
    #expect(StoreKitPassStore.describe(StoreKitError.userCancelled).contains("sign-in was cancelled"))
    #expect(StoreKitPassStore.describe(StoreKitError.notAvailableInStorefront).contains("country"))
    #expect(StoreKitPassStore.describe(Product.PurchaseError.purchaseNotAllowed).contains("turned off"))
    let other = StoreKitPassStore.describe(NSError(domain: "ASDErrorDomain", code: 530))
    #expect(other.contains("ASDErrorDomain 530"), "an unknown error keeps its code so a screenshot can identify it")
}

@MainActor
@Test func aFailedBuyShowsItsReason() async throws {
    let app = try makeApp(.buyFails)
    let outcome = await app.buyPass(from: nil)
    #expect(outcome == .failed(.store(FakePassStore.storeError)))
    #expect(app.purchaseFeedback == .buyFailed(.store(FakePassStore.storeError)))
    #expect(!app.buying, "the Buy button comes back")
    #expect(!app.hasPass)
}

@MainActor
@Test func aCancelledBuyIsSaidOutLoud() async throws {
    let app = try makeApp(.buyCancelled)
    #expect(await app.buyPass(from: nil) == .cancelled)
    #expect(app.purchaseFeedback == .buyCancelled)
}

@MainActor
@Test func aPendingBuyShowsTheApprovalAlert() async throws {
    let app = try makeApp(.pending)
    #expect(await app.buyPass(from: nil) == .pending)
    #expect(app.purchaseFeedback == .buyPending)
}

@MainActor
@Test func aSuccessfulBuyHasNoAlertAndOpensThePass() async throws {
    let app = try makeApp(.notPurchased)
    #expect(await app.buyPass(from: nil) == .purchased)
    #expect(app.purchaseFeedback == nil)
    #expect(app.hasPass)
}

@MainActor
@Test func restoreAnswersFoundNoneOrFailed() async throws {
    let found = try makeApp(.restoreFound)
    #expect(await found.restorePass() == .found)
    #expect(found.purchaseFeedback == .restored)
    #expect(found.hasPass)
    #expect(!found.restoring)

    let none = try makeApp(.restoreNone)
    #expect(await none.restorePass() == .none)
    #expect(none.purchaseFeedback == .restoreNone)

    let failed = try makeApp(.restoreFails)
    #expect(await failed.restorePass() == .failed(FakePassStore.storeError))
    #expect(failed.purchaseFeedback == .restoreFailed(FakePassStore.storeError))
}

@MainActor
@Test func aDemoLaunchRestoreSeedsTheFrameWithoutAnAlert() async throws {
    let app = try makeApp(.restoreNone)
    await app.restorePass(announce: false)
    #expect(app.lastRestore == RestoreOutcome.none)
    #expect(app.purchaseFeedback == nil)
}
