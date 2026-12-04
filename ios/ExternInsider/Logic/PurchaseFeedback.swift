import Foundation

/// What the app tells the person after Buy or Restore Purchases. Pure: the views turn it into an alert,
/// with the words from contract.json app.pass. A finished purchase has no alert: the success screen opens.
nonisolated enum PurchaseFeedback: Equatable, Sendable {
    case buyFailed(PurchaseFailure)
    case buyCancelled
    case buyPending
    case restored
    case restoreNone
    case restoreFailed(String)

    static func after(_ outcome: BuyOutcome) -> PurchaseFeedback? {
        switch outcome {
        case .purchased: nil
        case .pending: .buyPending
        case .cancelled: .buyCancelled
        case .failed(let why): .buyFailed(why)
        }
    }

    static func after(_ outcome: RestoreOutcome) -> PurchaseFeedback {
        switch outcome {
        case .found: .restored
        case .none: .restoreNone
        case .failed(let why): .restoreFailed(why)
        }
    }

    /// The contract key of the alert title, in app.pass.
    var titleKey: String {
        switch self {
        case .buyFailed: "buyFailedTitle"
        case .buyCancelled: "buyCancelledTitle"
        case .buyPending: "buyPendingTitle"
        case .restored: "restoredAlertTitle"
        case .restoreNone: "restoreNoneTitle"
        case .restoreFailed: "restoreFailedTitle"
        }
    }

    /// The alert message. `copy` is app.pass. `webAccounts` picks the restore-none line that mentions web sign-in.
    func message(_ copy: (String) -> String, webAccounts: Bool) -> String {
        switch self {
        case .buyFailed(let why):
            Contract.fill(copy("buyFailedBody"), ["text": PurchaseFeedback.detail(why, copy)])
        case .buyCancelled: copy("buyCancelledBody")
        case .buyPending: copy("pendingNote")
        case .restored: copy("restoredNote")
        case .restoreNone: copy(webAccounts ? "restoreNone" : "restoreNoneApp")
        case .restoreFailed(let why): Contract.fill(copy("restoreFailedBody"), ["text": PurchaseFeedback.sentence(why)])
        }
    }

    static func detail(_ failure: PurchaseFailure, _ copy: (String) -> String) -> String {
        switch failure {
        case .productNotLoaded: copy("failNoProduct")
        case .unverified: copy("failUnverified")
        case .notActiveAfterPurchase: copy("failNotActive")
        case .store(let text): sentence(text)
        }
    }

    /// Ends the App Store's text with a full stop so it reads as a sentence inside the message.
    static func sentence(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let last = trimmed.last else { return "" }
        return ".!?".contains(last) ? trimmed : trimmed + "."
    }
}
