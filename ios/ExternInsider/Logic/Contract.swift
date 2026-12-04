import Foundation

/// The parts of shared/contract.json the app uses. Xcode copies the file into the bundle ("Copy shared content"),
/// so copy, ids, limits and tokens have one owner. Never repeat one of its strings in Swift.
/// The web price and the web payment ids are left out on purpose: the app only ever shows StoreKit's price.
nonisolated struct Contract: Decodable, Sendable {
    let brand: Brand
    let address: Address
    let apple: Apple
    let pass: Pass
    let questions: Questions
    let feed: FeedCopy
    let email: Email
    let auth: Auth
    let tokens: Tokens
    let analytics: AnalyticsNames
    let honesty: Honesty

    struct Brand: Decodable, Sendable {
        let name, site, sender, contactEmail, independentLine, independentShort, heroTitle, heroLead: String
    }

    struct Address: Decodable, Sendable {
        let postal: String
        let pending: Bool
    }

    struct Apple: Decodable, Sendable {
        let bundleId, refundUrlText: String
    }

    struct Pass: Decodable, Sendable {
        let name, title, appleProductId, refundText, appSubhead, priceLabel, keepLine, noEndLine: String
        let appPaymentLine, appleRefundLine, alwaysFreeBadge, alwaysFree, cantDoLead, cantDo, activeTitleApp: String
        let benefits: [String]
        let buttons: Buttons
        /// Only the Debug fake store reads this, to print a price without a literal in Swift.
        let priceCents: Int

        struct Buttons: Decodable, Sendable {
            let buyApp, see, restore, signInWebBuyer, openQuestions: String
        }
    }

    struct Questions: Decodable, Sendable {
        let freeMax, minSetSize: Int
        let label, sourcedFromLead, howMadeLead, howMade, howMadeShort, howMadeGeneral, noAnswerKey, freeSample, sampleTag: String
        let tipsLead: String
        let lockedMore, notGeneratedTitle, notGeneratedBadge, guideButton: String
        let categories: [String: CategoryCopy]
        let formats: [String: FormatCopy]

        struct CategoryCopy: Decodable, Sendable {
            let type, locked, chip: String
            /// Singular then plural: ["question", "questions"].
            let unit: [String]
        }

        struct FormatCopy: Decodable, Sendable {
            let exercise: String
        }
    }

    struct FeedCopy: Decodable, Sendable {
        let freshDays, maxApplyHostLength: Int
        let labels: Labels

        struct Labels: Decodable, Sendable {
            let types: [String: String]
            let statuses: [String: String]
            let unstatedNote, new, added, daysLeft, dayLeft, timeNotStated, timeNotStatedApp, applyBy, closesToday: String
            let noClosingDate, poolNoClosing, applyOn, applyOnFallbackHost, joinPoolApp, applyNote, finalWord: String
            let lastChecked, closedAction, closedBody, poolBoxTitle, poolBoxBody, staleTitle, staleBody, unconfirmedBody: String
        }
    }

    struct Email: Decodable, Sendable {
        let consentVersion, consentText, placeholder, cardTitle, roundupCheckbox, roundupCheckboxSenderLead: String
        let sentTitleApp, sentBody: String
        let signedUpFor: [String]
        let buttons: Buttons

        struct Buttons: Decodable, Sendable {
            let app: String
        }
    }

    struct Auth: Decodable, Sendable {
        let codeLength: Int
        let codeLabel, alreadyLinked, alreadyLinkedBody, noPassForEmail, deleteConfirm: String
        /// False until the website's sign-in, linking and email list are live. Until then the app hides them.
        let webAccountsOpen: Bool
    }

    struct Tokens: Decodable, Sendable {
        let navy, paper, yellow, ink, red, canvas, tint, white, muted, line, disabled, switchOffTrack, switchOffBorder: String
        let radius: Radius
        let border: Border
        let shadow: Shadow
        let minTapTarget: Double

        struct Radius: Decodable, Sendable {
            let card, box, button, buttonSmall, input, notice, badge, chip, mono, lock, price: Double
        }

        struct Border: Decodable, Sendable {
            let standard, button: Double
        }

        struct Shadow: Decodable, Sendable {
            let card, primary: String
        }
    }

    struct AnalyticsNames: Decodable, Sendable {
        let events, passViewedFrom: [String]
    }

    struct Honesty: Decodable, Sendable {
        let appNeverMentions: [String]
    }
}

nonisolated extension Contract {
    /// Decoded once from the bundle. The build phase always copies contract.json, so a missing file is a broken build.
    static let shared: Contract = {
        guard let url = Bundle.main.url(forResource: "contract", withExtension: "json"),
              let data = try? Data(contentsOf: url) else {
            fatalError("contract.json is missing from the app bundle. Check the Copy shared content build phase.")
        }
        do {
            return try JSONDecoder().decode(Contract.self, from: data)
        } catch {
            fatalError("contract.json does not match Contract.swift: \(error)")
        }
    }()

    /// Fills the {name} holes of a contract template: fill("… {count} hospitals", ["count": 16]).
    static func fill(_ template: String, _ values: [String: any CustomStringConvertible]) -> String {
        values.reduce(template) { text, pair in
            text.replacingOccurrences(of: "{\(pair.key)}", with: pair.value.description)
        }
    }

    /// The sender line that sits under every email form: sender, contact email. The postal part is left out
    /// while address.postal is empty (the owner chose not to publish a mailing address), with no dangling comma.
    var senderLine: String {
        let postal = address.postal.trimmingCharacters(in: .whitespacesAndNewlines)
        let sender = postal.isEmpty ? brand.sender : "\(brand.sender), \(postal)"
        return "\(sender) · \(brand.contactEmail)"
    }
}
