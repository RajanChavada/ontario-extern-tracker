import Foundation
import SwiftUI

// Copy that only the app shows lives in shared/contract.json under "app", one block per screen.
// Each screen folder declares its own Decodable type for its block, so two people building
// two screens never edit the same Swift type.

nonisolated private struct AnyKey: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }
    init(_ string: String) { stringValue = string }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { nil }
}

nonisolated private struct AppBlock<T: Decodable>: Decodable {
    let value: T

    init(from decoder: any Decoder) throws {
        guard let name = decoder.userInfo[AppBlock.nameKey] as? String else {
            throw DecodingError.dataCorrupted(.init(codingPath: [], debugDescription: "No block name"))
        }
        let root = try decoder.container(keyedBy: AnyKey.self)
        let app = try root.nestedContainer(keyedBy: AnyKey.self, forKey: AnyKey("app"))
        value = try app.decode(T.self, forKey: AnyKey(name))
    }

    static var nameKey: CodingUserInfoKey { CodingUserInfoKey(rawValue: "appBlock")! }
}

nonisolated extension Contract {
    /// Decodes "app.<name>" from the bundled contract: `static let copy = Contract.appCopy(HomeCopy.self, "home")`.
    /// A block that does not match its Swift type is a broken build, the same as the contract itself.
    static func appCopy<T: Decodable>(_ type: T.Type, _ name: String) -> T {
        guard let url = Bundle.main.url(forResource: "contract", withExtension: "json"),
              let data = try? Data(contentsOf: url) else {
            fatalError("contract.json is missing from the app bundle.")
        }
        let decoder = JSONDecoder()
        decoder.userInfo[AppBlock<T>.nameKey] = name
        do {
            return try decoder.decode(AppBlock<T>.self, from: data).value
        } catch {
            fatalError("contract.json app.\(name) does not match \(T.self): \(error)")
        }
    }

    /// Singular or plural from a two-item list such as ["{n} posting", "{n} postings"].
    static func counted(_ forms: [String], _ n: Int) -> String {
        guard forms.count == 2 else { return forms.first ?? "" }
        return fill(n == 1 ? forms[0] : forms[1], ["n": n])
    }

    /// Fills the {name} holes of a template. The values named in `bold` come out bold.
    static func styled(_ template: String, _ values: [String: String], bold: Set<String> = []) -> AttributedString {
        var out = AttributedString()
        var rest = Substring(template)
        while let open = rest.firstIndex(of: "{"), let close = rest[open...].firstIndex(of: "}") {
            out += AttributedString(String(rest[..<open]))
            let name = String(rest[rest.index(after: open)..<close])
            var piece = AttributedString(values[name] ?? "")
            if bold.contains(name) { piece.inlinePresentationIntent = .stronglyEmphasized }
            out += piece
            rest = rest[rest.index(after: close)...]
        }
        out += AttributedString(String(rest))
        return out
    }

    /// Plain text made bold, for joining with other pieces.
    static func bold(_ text: String) -> AttributedString {
        var piece = AttributedString(text)
        piece.inlinePresentationIntent = .stronglyEmphasized
        return piece
    }
}

/// One flat block of "app" copy, read by key: `let c = Copy.block("pass"); c["tryAgain"]`.
/// A missing key is a broken build, the same as a block that fails to decode.
nonisolated struct Copy: Decodable, Sendable {
    private let values: [String: String]

    init(from decoder: any Decoder) throws {
        values = try [String: String](from: decoder)
    }

    static func block(_ name: String) -> Copy { Contract.appCopy(Copy.self, name) }

    subscript(_ key: String) -> String {
        guard let text = values[key] else { fatalError("contract.json app copy key is missing: \(key)") }
        return text
    }

    func callAsFunction(_ key: String, _ fills: [String: any CustomStringConvertible]) -> String {
        Contract.fill(self[key], fills)
    }
}
