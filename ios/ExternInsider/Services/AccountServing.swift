import Foundation

/// GET /api/entitlement.
nonisolated struct EntitlementReply: Decodable, Equatable, Sendable {
    let signedIn: Bool
    let email: String?
    let hasPass: Bool
    let refunded: Bool
}

/// POST /api/auth/verify-code.
nonisolated struct SignInReply: Decodable, Equatable, Sendable {
    let email: String
    let hasPass: Bool
}

nonisolated enum AccountError: Error, Equatable, Sendable {
    /// No API address is set in this build.
    case unavailable
    case badRequest
    /// Wrong, expired, used and locked codes all read the same.
    case invalidCode
    case invalidTransaction
    /// This Apple purchase is linked to another email.
    case alreadyLinked
    case signedOut
    case rateLimited
    case failed
}

/// The forms that can sign someone up for the email roundup. The server records which one was used.
nonisolated enum SignupSurface: String, Sendable {
    case firstOpen = "ios-first-open"
    case priming = "ios-priming"
    case alertsOff = "ios-alerts-off"
    case addEmailCheckbox = "ios-add-email-checkbox"
}

nonisolated extension ServerState {
    init(_ reply: EntitlementReply) {
        if reply.hasPass {
            self = .active
        } else if reply.refunded {
            self = .refunded
        } else {
            self = reply.signedIn ? .noPass : .signedOut
        }
    }
}

/// Sign-in by emailed code, linking an Apple purchase to an email, and the email roundup signup.
/// The app works without any of it: an account is only needed to use a pass in both places.
@MainActor protocol AccountServing: AnyObject {
    /// False when this build has no API address.
    var isAvailable: Bool { get }
    /// A sign-in token is stored on this device.
    var hasSession: Bool { get }
    func requestCode(email: String) async throws
    func verifyCode(email: String, code: String) async throws -> SignInReply
    /// Never fails for a bad token: that reads as signed out and the token is dropped.
    func entitlement(appleTransaction: String?) async throws -> EntitlementReply
    /// Returns whether the linked purchase is active.
    func linkApplePurchase(_ signedTransaction: String) async throws -> Bool
    /// Pressing the button is the consent. The server emails a link to confirm.
    func signup(email: String, surface: SignupSurface) async throws
    func signOut() async
    func deleteAccount() async throws
}
