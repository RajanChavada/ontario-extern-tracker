import Foundation
import Testing
@testable import ExternInsider

// The honesty lint over every Swift file of the app target, read from disk.
// The rules live in shared/contract.json ("honesty"), the same list the website tests use.

nonisolated private struct HonestyRules {
    let allowed: [String]
    let forbidden: [NSRegularExpression]
    let appNeverMentions: [String]
    let refundText: String
    let price: String

    init() throws {
        let contract = try Repo.object("shared/contract.json")
        let honesty = try #require(contract["honesty"] as? [String: Any])
        let pass = try #require(contract["pass"] as? [String: Any])
        allowed = try #require(honesty["allowed"] as? [String])
        forbidden = try #require(honesty["forbidden"] as? [String]).map {
            try NSRegularExpression(pattern: $0, options: [.caseInsensitive])
        }
        appNeverMentions = try #require(honesty["appNeverMentions"] as? [String])
        refundText = try #require(pass["refundText"] as? String)
        let cents = try #require(pass["priceCents"] as? Int)
        price = "\(cents / 100)." + String(format: "%02d", cents % 100)
    }

    /// Approved negations such as "No subscription" are removed before the forbidden patterns run.
    func forbiddenHits(in text: String) -> [String] {
        let cleaned = allowed.reduce(text) { $0.replacingOccurrences(of: $1, with: " ") }
        let range = NSRange(cleaned.startIndex..., in: cleaned)
        return forbidden.compactMap { pattern in
            pattern.firstMatch(in: cleaned, range: range).flatMap { Range($0.range, in: cleaned) }.map { String(cleaned[$0]) }
        }
    }
}

@Test func theLintCatchesWhatItShould() throws {
    let rules = try HonestyRules()
    #expect(rules.forbidden.count >= 20 && rules.appNeverMentions.count >= 4)
    #expect(!rules.forbiddenHits(in: "Join the season pass").isEmpty)
    #expect(!rules.forbiddenHits(in: "It renews each year").isEmpty)
    #expect(rules.forbiddenHits(in: "Pay once. No subscription. Nothing renews.").isEmpty)
}

@Test func swiftSourcesStayHonest() throws {
    let rules = try HonestyRules()
    let files = Repo.appSources()
    #expect(files.count >= 8, "the app sources were not found on disk")
    let priceLiteral = try NSRegularExpression(pattern: #"\$\s?\d+\.\d\d"#)
    let redText = try NSRegularExpression(pattern: #"foreground(Style|Color)\(\s*(Theme)?\.red\b"#)

    for file in files {
        let name = file.lastPathComponent
        let text = try String(contentsOf: file, encoding: .utf8)
        let range = NSRange(text.startIndex..., in: text)
        let lower = text.lowercased()

        let hits = rules.forbiddenHits(in: text)
        #expect(hits.isEmpty, "\(name) has a forbidden phrase: \(hits)")
        for term in rules.appNeverMentions {
            #expect(!lower.contains(term.lowercased()), "\(name) mentions \"\(term)\"")
        }
        #expect(!text.contains(rules.refundText), "\(name) retypes the refund sentence. Read it from the contract.")
        #expect(!text.contains(rules.price), "\(name) has the price as a literal. Show the store's displayPrice.")
        #expect(priceLiteral.firstMatch(in: text, range: range) == nil, "\(name) has a price literal")
        #expect(redText.firstMatch(in: text, range: range) == nil, "\(name) uses red as a text colour (decision D-024)")
    }
}
