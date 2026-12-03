import Foundation

/// One purchase row as the server keeps it. Times are unix seconds.
nonisolated struct PurchaseRow: Decodable, Equatable, Sendable {
    let grantedAt: Int?
    let revokedAt: Int?
}

nonisolated enum Entitlement {
    /// Mirrors hasPass in assets/rules.js: on when at least one purchase was granted and not revoked.
    /// shared/fixtures/entitlement.json pins both.
    static func hasPass(_ rows: [PurchaseRow]) -> Bool {
        rows.contains { $0.grantedAt != nil && $0.revokedAt == nil }
    }

    /// The pure reducer. The pass-state fixture in the shared fixtures folder holds every combination.
    /// 1. StoreKit owns the pass: active from Apple. Apple wins when both sources are active.
    /// 2. The signed-in email has the pass: active from the web.
    /// 3. A store that is not ready (pending, loading, unavailable) shows as itself, because the pass
    ///    screen cannot offer Buy without it.
    /// 4. The store is ready and owns nothing: unknown until the server answers, refunded when either
    ///    source reports a refund, else not purchased.
    static func passState(store: StoreState, server: ServerState) -> PassState {
        if case .ready(owned: true, _) = store { return .active(.apple) }
        if server == .active { return .active(.web) }
        switch store {
        case .pending: return .pending
        case .loading: return .loading
        case .unavailable: return .unavailable
        case .ready(_, let revoked):
            if server == .unknown { return .unknown }
            return revoked || server == .refunded ? .refunded : .notPurchased
        }
    }
}
