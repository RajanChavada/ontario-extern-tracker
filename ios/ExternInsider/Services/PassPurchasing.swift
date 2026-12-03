import Foundation
import Observation

nonisolated enum BuyOutcome: Equatable, Sendable {
    case purchased, pending, cancelled, failed
}

nonisolated enum RestoreOutcome: Equatable, Sendable {
    case found, none
}

/// The one in-app purchase. The real store is StoreKit 2. Tests and demo launches use FakePassStore.
@MainActor protocol PassPurchasing: AnyObject, Observable {
    var state: StoreState { get }
    /// The store's own price text. nil until the product loads, and the Buy button stays hidden until then.
    var displayPrice: String? { get }
    /// The signed record of the current purchase, sent to the server to link it to an email.
    var signedTransaction: String? { get }
    /// Loads the product and starts listening for purchases made or refunded elsewhere.
    func start()
    /// "Try again" after the store could not be reached.
    func reload() async
    func buy() async -> BuyOutcome
    func restore() async -> RestoreOutcome
}
