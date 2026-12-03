import SwiftUI

/// A colour token from the contract: "#14213D" or "rgba(20,33,61,.68)".
nonisolated struct TokenColor: Equatable, Sendable {
    let red, green, blue, alpha: Double

    init?(_ token: String) {
        let text = token.trimmingCharacters(in: .whitespaces)
        if text.hasPrefix("#"), text.count == 7, let value = Int(text.dropFirst(), radix: 16) {
            red = Double((value >> 16) & 0xFF) / 255
            green = Double((value >> 8) & 0xFF) / 255
            blue = Double(value & 0xFF) / 255
            alpha = 1
            return
        }
        guard text.hasPrefix("rgba("), text.hasSuffix(")") else { return nil }
        let parts = text.dropFirst(5).dropLast().split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        guard parts.count == 4, let r = Double(parts[0]), let g = Double(parts[1]), let b = Double(parts[2]),
              let a = Double(parts[3].hasPrefix(".") ? "0" + parts[3] : parts[3]) else { return nil }
        red = r / 255
        green = g / 255
        blue = b / 255
        alpha = a
    }
}

/// A hard offset shadow with no blur, from a token such as "0 3px 0 #14213D".
nonisolated struct HardShadow: Equatable, Sendable {
    let y: Double
    let color: TokenColor

    init?(_ token: String) {
        let parts = token.split(separator: " ")
        guard parts.count == 4, let y = Double(parts[1].replacingOccurrences(of: "px", with: "")),
              let color = TokenColor(String(parts[3])) else { return nil }
        self.y = y
        self.color = color
    }
}

extension Color {
    init(_ token: TokenColor) {
        self.init(.sRGB, red: token.red, green: token.green, blue: token.blue, opacity: token.alpha)
    }

    /// A token that does not parse shows as clear. A unit test checks that every contract token parses.
    init(token: String) {
        self = TokenColor(token).map(Color.init) ?? .clear
    }
}

/// Colours, radii, borders, shadows and the minimum tap target. Every value is read from
/// shared/contract.json ("tokens"), the same values the website's CSS uses.
enum Theme {
    private static let tokens = Contract.shared.tokens

    static let navy = Color(token: tokens.navy)
    static let paper = Color(token: tokens.paper)
    static let yellow = Color(token: tokens.yellow)
    static let ink = Color(token: tokens.ink)
    /// Never a text colour (decision D-024). Only the closing-soon badge border and its dot.
    static let red = Color(token: tokens.red)
    static let canvas = Color(token: tokens.canvas)
    static let tint = Color(token: tokens.tint)
    static let white = Color(token: tokens.white)
    static let muted = Color(token: tokens.muted)
    static let line = Color(token: tokens.line)
    static let disabled = Color(token: tokens.disabled)
    static let switchOffTrack = Color(token: tokens.switchOffTrack)
    static let switchOffBorder = Color(token: tokens.switchOffBorder)

    static let radius = tokens.radius
    static let border = CGFloat(tokens.border.standard)
    static let buttonBorder = CGFloat(tokens.border.button)
    static let minTap = CGFloat(tokens.minTapTarget)
    static let cardShadow = HardShadow(tokens.shadow.card)
    static let primaryShadow = HardShadow(tokens.shadow.primary)

    /// The side margin every screen uses.
    static let pad: CGFloat = 20
}

/// The text sizes the frames use. Each one scales with Dynamic Type.
enum TextStyle {
    case wordmark, heroTitle, screenTitle, navTitle, sectionTitle, cardTitle
    case body, bodyStrong, lead, row, rowDetail, small, smallStrong, tiny
    case button, buttonSmall, link, chip, badge, sampleTag, label, tab, monogram, when
    case question, questionType

    var size: CGFloat {
        switch self {
        case .question: 13
        case .questionType: 10.5
        case .heroTitle: 28
        case .screenTitle: 26
        case .wordmark: 19
        case .navTitle, .button: 17
        case .sectionTitle: 16
        case .cardTitle: 15.5
        case .body, .bodyStrong, .link: 15
        case .lead, .row, .buttonSmall: 14.5
        case .chip: 13
        case .small, .smallStrong: 12.5
        case .rowDetail, .monogram, .when: 12
        case .label: 11.5
        case .tiny, .badge: 11
        case .tab: 10.5
        case .sampleTag: 8.5
        }
    }

    var weight: Font.Weight {
        switch self {
        case .wordmark, .monogram, .sampleTag, .questionType: .heavy
        case .heroTitle, .screenTitle, .navTitle, .sectionTitle, .cardTitle, .button, .buttonSmall, .badge, .label, .bodyStrong, .smallStrong: .bold
        case .row, .link, .chip, .tab, .question: .semibold
        case .body, .lead, .rowDetail, .small, .tiny, .when: .regular
        }
    }

    /// Titles use the rounded face, like the mock-up's headings.
    var design: Font.Design {
        switch self {
        case .wordmark, .heroTitle, .screenTitle, .navTitle, .sectionTitle, .cardTitle: .rounded
        default: .default
        }
    }

    var relativeTo: Font.TextStyle {
        switch self {
        case .heroTitle, .screenTitle: .title
        case .wordmark, .navTitle, .sectionTitle, .cardTitle, .button: .headline
        case .body, .bodyStrong, .lead, .row, .link, .buttonSmall: .body
        case .chip, .small, .smallStrong, .rowDetail, .when, .question: .footnote
        case .label, .tiny, .badge, .tab, .monogram, .sampleTag, .questionType: .caption2
        }
    }

    /// The CSS line-height of the frames, as a multiple of the size. The page default is 1.4.
    var lineHeight: CGFloat {
        switch self {
        case .cardTitle: 1.25
        case .sectionTitle: 1.2
        case .tiny, .question, .questionType: 1.35
        default: 1.4
        }
    }

    var uiWeight: UIFont.Weight {
        switch weight {
        case .heavy: .heavy
        case .bold: .bold
        case .semibold: .semibold
        default: .regular
        }
    }
}

private struct ScaledFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let style: TextStyle
    private let lineHeight: CGFloat

    init(_ style: TextStyle, lineHeight: CGFloat?) {
        self.style = style
        self.lineHeight = lineHeight ?? style.lineHeight
        _size = ScaledMetric(wrappedValue: style.size, relativeTo: style.relativeTo)
    }

    func body(content: Content) -> some View {
        // CSS puts half the extra line height above and below each line. SwiftUI adds none, so the
        // frames' text sits 2 to 4 pt further apart than plain SwiftUI text. Pad to the same line box.
        // Measured from the plain font, and never negative. Fix round 3 tried the rounded font's height with
        // negative padding: SwiftUI draws rounded lines taller than UIFont reports, and 3 frames got worse.
        let natural = UIFont.systemFont(ofSize: size, weight: style.uiWeight).lineHeight
        let extra = max(0, size * lineHeight - natural)
        content
            .font(.system(size: size, weight: style.weight, design: style.design))
            .lineSpacing(extra)
            .padding(.vertical, extra / 2)
    }
}

extension View {
    /// One of the frame text sizes, scaled with Dynamic Type, with the frame's line height.
    /// `lineHeight` overrides the style's CSS line-height where one screen sets its own.
    func textStyle(_ style: TextStyle, lineHeight: CGFloat? = nil) -> some View {
        modifier(ScaledFont(style, lineHeight: lineHeight))
    }
}
