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

    var displayPrice: String? { product?.displayPrice }

    init(productID: String = Contract.shared.pass.appleProductId) {
        self.productID = productID
    }

    func start() {
        guard updates == nil else { return }
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result { await transaction.finish() }
                await self?.transactionArrived()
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
        guard let product else { return .failed }
        do {
            switch try await product.purchase() {
            case .success(.verified(let transaction)):
                await transaction.finish()
                await transactionArrived()
                if case .ready(owned: true, _) = state { return .purchased }
                return .failed
            case .success(.unverified):
                return .failed
            case .pending:
                waitingForApproval = true
                await refresh()
                return .pending
            case .userCancelled:
                return .cancelled
            @unknown default:
                return .failed
            }
        } catch {
            return .failed
        }
    }

    func restore() async -> RestoreOutcome {
        try? await AppStore.sync()
        await refresh()
        if case .ready(owned: true, _) = state { return .found }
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
}
