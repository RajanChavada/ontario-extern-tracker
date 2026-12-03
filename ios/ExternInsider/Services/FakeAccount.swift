#if DEBUG
import Foundation

/// An account service with a fixed answer for each case, for tests and demo launches (-EIAccount).
/// Debug builds only. It never touches the network or the Keychain.
final class FakeAccount: AccountServing {
    nonisolated enum Kind: String, CaseIterable, Sendable {
        /// Not signed in.
        case none
        /// Signed in with an email that bought the pass on the web.
        case signedIn
        /// Signed in with an email that has no pass.
        case signedInNoPass
        /// Signed in, and this Apple purchase is linked to the email.
        case linked
        /// This Apple purchase is already linked to a different email.
        case linkedElsewhere
    }

    /// The one code the fake accepts.
    nonisolated static let code = "482915"

    let kind: Kind
    private(set) var email: String?
    private(set) var signups: [SignupSurface] = []

    /// Follows the contract by default like the live client, so demo frames show what a Release build shows.
    let isAvailable: Bool

    init(_ kind: Kind, available: Bool = Contract.shared.auth.webAccountsOpen) {
        self.kind = kind
        isAvailable = available
        email = kind == .none ? nil : Contract.shared.email.placeholder
    }
    var hasSession: Bool { email != nil }

    private var emailHasPass: Bool { kind == .signedIn || kind == .linked }

    func requestCode(email: String) async throws {}

    func verifyCode(email: String, code: String) async throws -> SignInReply {
        guard code == FakeAccount.code else { throw AccountError.invalidCode }
        self.email = email
        return SignInReply(email: email, hasPass: emailHasPass)
    }

    func entitlement(appleTransaction: String?) async throws -> EntitlementReply {
        let signedIn = email != nil
        let hasPass = (signedIn && emailHasPass) || (appleTransaction != nil && kind != .linkedElsewhere)
        return EntitlementReply(signedIn: signedIn, email: email, hasPass: hasPass, refunded: false)
    }

    func linkApplePurchase(_ signedTransaction: String) async throws -> Bool {
        guard email != nil else { throw AccountError.signedOut }
        if kind == .linkedElsewhere { throw AccountError.alreadyLinked }
        return true
    }

    func signup(email: String, surface: SignupSurface) async throws {
        signups.append(surface)
    }

    func signOut() async {
        email = nil
    }

    func deleteAccount() async throws {
        guard email != nil else { throw AccountError.signedOut }
        email = nil
    }
}
#endif
