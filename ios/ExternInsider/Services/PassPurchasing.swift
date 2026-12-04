import Foundation
import Observation

/// Why a purchase did not open the pass. `store` carries the App Store's own reason, in plain words.
nonisolated enum PurchaseFailure: Equatable, Sendable {
    /// The product never loaded, so there was nothing to buy.
    case productNotLoaded
    /// Apple returned a transaction that did not pass verification.
    case unverified
    /// The App Store said the purchase finished, but no current entitlement shows the pass yet.
    case notActiveAfterPurchase
    /// StoreKit threw. The text says why.
    case store(String)
}

nonisolated enum BuyOutcome: Equatable, Sendable {
    case purchased, pending, cancelled
    case failed(PurchaseFailure)
}

nonisolated enum RestoreOutcome: Equatable, Sendable {
    case found, none
    /// The App Store could not be asked (no sign-in, no network). The text says why.
    case failed(String)
}

/// The one in-app purchase. The real store is StoreKit 2. Tests and demo launches use FakePassStore.
@MainActor protocol PassPurchasing: AnyObject, Observable {
    var state: StoreState { get }
    /// The store's own price text. nil until the product loads, and the Buy button stays hidden until then.
    var displayPrice: String? { get }
    /// The signed record of the current purchase, sent to the server to link it to an email.
    var signedTransaction: String? { get }
    /// Called after a purchase arrives outside `buy()`: an approved Ask to Buy, a purchase on another device,
    /// or a refund. The app reloads what the pass opens.
    var onEntitlementChange: (@MainActor () async -> Void)? { get set }
    /// Loads the product and starts listening for purchases made or refunded elsewhere.
    func start()
    /// "Try again" after the store could not be reached.
    func reload() async
    func buy() async -> BuyOutcome
    func restore() async -> RestoreOutcome
}
