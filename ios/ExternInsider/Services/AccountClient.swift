import Foundation
import Security

/// The sign-in token, kept in the Keychain on this device only. It is never written anywhere else.
nonisolated enum Keychain {
    private static var item: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Contract.shared.apple.bundleId,
            kSecAttrAccount as String: "session-token",
        ]
    }

    static func load() -> String? {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// nil removes the token.
    static func save(_ token: String?) {
        SecItemDelete(item as CFDictionary)
        guard let token else { return }
        var add = item
        add[kSecValueData as String] = Data(token.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}

/// The real account service: URLSession to the API origin from Info.plist. Routes: architecture section 8.
final class AccountClient: AccountServing {
    /// The header that carries the signed Apple purchase record.
    nonisolated static let appleHeader = "X-EI-Apple-Transaction"

    private let base: URL?
    private let session: URLSession
    private var token: String?

    init(base: URL? = AppConfig.current.apiBaseURL, session: URLSession = .shared) {
        self.base = base
        self.session = session
        token = Keychain.load()
    }

    /// Needs a server address and the website's accounts to be open (auth.webAccountsOpen in the contract).
    var isAvailable: Bool { base != nil && Contract.shared.auth.webAccountsOpen }
    var hasSession: Bool { token != nil }

    func requestCode(email: String) async throws {
        _ = try await send("POST", "api/auth/request-code", body: ["email": email])
    }

    func verifyCode(email: String, code: String) async throws -> SignInReply {
        struct Reply: Decodable {
            let email: String
            let hasPass: Bool
            let token: String?
        }
        let data = try await send("POST", "api/auth/verify-code", body: ["email": email, "code": code, "client": "ios"])
        guard let reply = try? JSONDecoder().decode(Reply.self, from: data), let newToken = reply.token else {
            throw AccountError.failed
        }
        setToken(newToken)
        return SignInReply(email: reply.email, hasPass: reply.hasPass)
    }

    func entitlement(appleTransaction: String?) async throws -> EntitlementReply {
        let data = try await send("GET", "api/entitlement", appleTransaction: appleTransaction)
        guard let reply = try? JSONDecoder().decode(EntitlementReply.self, from: data) else { throw AccountError.failed }
        if !reply.signedIn, token != nil { setToken(nil) }
        return reply
    }

    func linkApplePurchase(_ signedTransaction: String) async throws -> Bool {
        struct Reply: Decodable { let active: Bool }
        let data = try await send("POST", "api/apple/link", body: ["signedTransaction": signedTransaction])
        guard let reply = try? JSONDecoder().decode(Reply.self, from: data) else { throw AccountError.failed }
        return reply.active
    }

    func signup(email: String, surface: SignupSurface) async throws {
        _ = try await send("POST", "api/signup", body: [
            "email": email, "surface": surface.rawValue, "consentVersion": Contract.shared.email.consentVersion,
        ])
    }

    func signOut() async {
        _ = try? await send("POST", "api/auth/sign-out", body: [:])
        setToken(nil)
    }

    func deleteAccount() async throws {
        _ = try await send("POST", "api/account/delete", body: [:])
        setToken(nil)
    }

    private func setToken(_ value: String?) {
        token = value
        Keychain.save(value)
    }

    private func send(_ method: String, _ path: String, body: [String: String]? = nil, appleTransaction: String? = nil) async throws -> Data {
        guard let base else { throw AccountError.unavailable }
        var request = URLRequest(url: base.appendingPathComponent(path))
        request.httpMethod = method
        request.cachePolicy = .reloadIgnoringLocalCacheData
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let appleTransaction { request.setValue(appleTransaction, forHTTPHeaderField: AccountClient.appleHeader) }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONEncoder().encode(body)
        }
        guard let (data, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else {
            throw AccountError.failed
        }
        switch http.statusCode {
        case 200: return data
        case 400:
            struct Problem: Decodable { let error: String }
            switch (try? JSONDecoder().decode(Problem.self, from: data))?.error {
            case "invalid_code": throw AccountError.invalidCode
            case "invalid_transaction": throw AccountError.invalidTransaction
            default: throw AccountError.badRequest
            }
        case 401: throw AccountError.signedOut
        case 409: throw AccountError.alreadyLinked
        case 429: throw AccountError.rateLimited
        default: throw AccountError.failed
        }
    }
}
