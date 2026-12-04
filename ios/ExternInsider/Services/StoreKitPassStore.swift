import Foundation
import Observation
import StoreKit

/// StoreKit 2 for the one non-consumable pass.
@Observable
final class StoreKitPassStore: PassPurchasing {
    private let productID: String
    private var product: Product?
    private var waitingForApproval = false
    private var updates: Task<Void, Never>?

    private(set) var state: StoreState = .loading
    private(set) var signedTransaction: String?
    @ObservationIgnored var onEntitlementChange: (@MainActor () async -> Void)?

    var displayPrice: String? { product?.displayPrice }

    init(productID: String = Contract.shared.pass.appleProductId) {
        self.productID = productID
    }

    func start() {
        guard updates == nil else { return }
        // Purchases that finish outside buy(): Ask to Buy approvals, another device, refunds, and a purchase
        // whose sheet was interrupted. Each one refreshes the pass and tells the app.
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result { await transaction.finish() }
                await self?.transactionArrived()
                await self?.onEntitlementChange?()
            }
        }
        Task { await reload() }
    }

    func reload() async {
        state = .loading
        product = try? await Product.products(for: [productID]).first
        await refresh()
    }

    func buy() async -> BuyOutcome {
        if product == nil { await reload() }
        guard let product else { return .failed(.productNotLoaded) }
        do {
            switch try await product.purchase() {
            case .success(.verified(let transaction)):
                await transaction.finish()
                await transactionArrived()
                if case .ready(owned: true, _) = state { return .purchased }
                return .failed(.notActiveAfterPurchase)
            case .success(.unverified):
                return .failed(.unverified)
            case .pending:
                waitingForApproval = true
                await refresh()
                return .pending
            case .userCancelled:
                return .cancelled
            @unknown default:
                return .failed(.store("The App Store returned an answer this version does not know."))
            }
        } catch {
            return .failed(.store(Self.describe(error)))
        }
    }

    /// Asks the App Store for this Apple account's purchases, then reads the current entitlements again.
    func restore() async -> RestoreOutcome {
        var syncError: (any Error)?
        do {
            try await AppStore.sync()
        } catch {
            syncError = error
        }
        await refresh()
        if case .ready(owned: true, _) = state { return .found }
        if let syncError { return .failed(Self.describe(syncError)) }
        return .none
    }

    private func transactionArrived() async {
        waitingForApproval = false
        await refresh()
    }

    /// Reads what this Apple account owns. A refunded purchase is no longer a current entitlement,
    /// so the latest transaction is checked for a revocation date.
    private func refresh() async {
        var owned = false
        var jws: String?
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result,
                  transaction.productID == productID, transaction.revocationDate == nil else { continue }
            owned = true
            jws = result.jwsRepresentation
        }
        var revoked = false
        if case .verified(let latest)? = await Transaction.latest(for: productID) {
            revoked = latest.revocationDate != nil
        }
        signedTransaction = jws

        if owned {
            state = .ready(owned: true, revoked: revoked)
        } else if waitingForApproval {
            state = .pending
        } else if product == nil {
            state = .unavailable
        } else {
            state = .ready(owned: false, revoked: revoked)
        }
    }

    /// A StoreKit error in plain words, with the error's own code so a screenshot is enough to tell them apart.
    nonisolated static func describe(_ error: any Error) -> String {
        let code = "(\((error as NSError).domain) \((error as NSError).code))"
        if let error = error as? StoreKitError {
            switch error {
            case .userCancelled: return "The App Store sign-in was cancelled \(code)"
            case .networkError: return "The App Store could not be reached. Check the connection \(code)"
            case .notAvailableInStorefront: return "The pass is not offered in this Apple account's App Store country \(code)"
            case .notEntitled: return "This Apple account is not allowed to make this purchase \(code)"
            case .systemError(let inner): return "The App Store had a problem: \(inner.localizedDescription) \(code)"
            case .unknown: return "The App Store did not say why \(code)"
            @unknown default: return "\(error.localizedDescription) \(code)"
            }
        }
        if let error = error as? Product.PurchaseError {
            switch error {
            case .purchaseNotAllowed: return "Purchases are turned off on this iPhone, for example by Screen Time \(code)"
            case .productUnavailable: return "The App Store says the pass is not available right now \(code)"
            default: return "\(error.localizedDescription) \(code)"
            }
        }
        return "\(error.localizedDescription) \(code)"
    }
}
