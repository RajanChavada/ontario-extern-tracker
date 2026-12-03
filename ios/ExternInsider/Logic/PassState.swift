import Foundation

// The pass has two sources: this Apple account (StoreKit) and the signed-in email (the server).
// Views read one PassState from Entitlement.passState and never two booleans.

nonisolated enum PassSource: Equatable, Sendable {
    case apple, web
}

/// What the pass screen shows.
nonisolated enum PassState: Equatable, Sendable {
    /// The store is ready and does not own the pass, and the server has not answered yet.
    case unknown
    case loading
    case unavailable
    case notPurchased
    case pending
    /// There is no active state without a source.
    case active(PassSource)
    case refunded

    var isActive: Bool {
        if case .active = self { return true }
        return false
    }
}

/// What StoreKit says about this Apple account.
nonisolated enum StoreState: Equatable, Sendable {
    case loading
    case unavailable
    /// `owned`: a current entitlement that was not revoked. `revoked`: a purchase Apple took back.
    case ready(owned: Bool, revoked: Bool)
    case pending
}

/// What the server says about the signed-in email.
nonisolated enum ServerState: Equatable, Sendable {
    case signedOut
    /// Signed in, and the entitlement has not been read yet.
    case unknown
    case noPass
    case active
    case refunded
}
