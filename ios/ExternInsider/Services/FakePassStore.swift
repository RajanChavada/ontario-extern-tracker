#if DEBUG
import Foundation
import Observation

/// A store with a fixed answer for each case, for tests and demo launches (-EIStore). Debug builds only.
@Observable
final class FakePassStore: PassPurchasing {
    nonisolated enum Kind: String, CaseIterable, Sendable {
        case loading, unavailable, pending, notPurchased, purchased, restoreNone, restoreFound, refunded
        /// Buy answers with a store error, or as if the person cancelled the sheet. Restore cannot reach the store.
        case buyFails, buyCancelled, restoreFails
    }

    let kind: Kind
    private(set) var state: StoreState
    private(set) var displayPrice: String?
    private(set) var signedTransaction: String?
    @ObservationIgnored var onEntitlementChange: (@MainActor () async -> Void)?

    init(_ kind: Kind) {
        self.kind = kind
        switch kind {
        case .loading: state = .loading
        case .unavailable: state = .unavailable
        case .pending: state = .pending
        case .purchased: state = .ready(owned: true, revoked: false)
        case .refunded: state = .ready(owned: false, revoked: true)
        case .notPurchased, .restoreNone, .restoreFound, .buyFails, .buyCancelled, .restoreFails:
            state = .ready(owned: false, revoked: false)
        }
        displayPrice = kind == .loading || kind == .unavailable ? nil : FakePassStore.price
        signedTransaction = kind == .purchased ? FakePassStore.sampleTransaction : nil
    }

    /// Built from the contract's cents so the price is never typed into Swift.
    static var price: String {
        let cents = Contract.shared.pass.priceCents
        return "$" + String(cents / 100) + "." + String(format: "%02d", cents % 100)
    }

    /// Not a real signed record. The fake account accepts it and no server ever sees it.
    static let sampleTransaction = "sample.transaction.record"

    /// The App Store's reason in the failing kinds.
    static let storeError = "The App Store could not be reached. Check the connection (SKErrorDomain 2)"

    func start() {}

    func reload() async {}

    func buy() async -> BuyOutcome {
        switch kind {
        case .loading, .unavailable: return .failed(.productNotLoaded)
        case .pending: return .pending
        case .buyFails: return .failed(.store(FakePassStore.storeError))
        case .buyCancelled: return .cancelled
        case .notPurchased, .purchased, .restoreNone, .restoreFound, .refunded, .restoreFails:
            own()
            return .purchased
        }
    }

    func restore() async -> RestoreOutcome {
        switch kind {
        case .purchased, .restoreFound:
            own()
            return .found
        case .restoreFails: return .failed(FakePassStore.storeError)
        case .loading, .unavailable, .pending, .notPurchased, .restoreNone, .refunded, .buyFails, .buyCancelled:
            return .none
        }
    }

    private func own() {
        state = .ready(owned: true, revoked: false)
        signedTransaction = FakePassStore.sampleTransaction
    }
}
#endif
