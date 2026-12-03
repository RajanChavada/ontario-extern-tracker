import Foundation
import StoreKitTest
import Testing
@testable import ExternInsider

/// The pass content bundled in the app (shared/generated/pass-content.json) and the App Store purchase that opens it.

@Test func theBundledPassContentIsTheRealSetsAndTheGuide() throws {
    let content = try #require(QuestionsClient.bundledContent, "pass-content.json is in the app and decodes")
    #expect(content.sets.count >= 6)
    for set in content.sets {
        #expect(set.info.scope == .general, "\(set.id)")
        #expect(!set.info.isSample, "\(set.id): a real set is never a sample")
        #expect((8...12).contains(set.questions.count), "\(set.id)")
        #expect(set.publicView() != nil, "\(set.id) keeps the free-sample rule")
        for question in set.questions {
            #expect((3...5).contains(question.tips?.count ?? 0), "\(set.id) \(question.id) has tips")
        }
    }
    let index = Set(QuestionsClient.bundledIndex().map(\.id))
    #expect(Set(content.sets.map(\.id)).isSubset(of: index), "every bundled set has its public view in the index")
    #expect(content.guide.sections.count >= 9)
    #expect(content.guide.sections.allSatisfy { !$0.blocks.isEmpty })
}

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
