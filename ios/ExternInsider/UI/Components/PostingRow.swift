import SwiftUI

/// One posting in a list: hospital tile, title, hospital line, badges, closing text, and a save button.
/// The row and the save button are two separate buttons side by side, never one inside the other.
struct PostingRow: View {
    struct BadgeItem: Equatable {
        let text: String
        let kind: Badge.Kind
    }

    let initials: String
    let title: String
    /// "Mackenzie Health", or "Sunnybrook · Last checked Nov 30" with the stamp in bold.
    let hospitalLine: AttributedString
    var badges: [BadgeItem] = []
    /// "Closes Dec 19 · 17 days left", with the date part in bold.
    var when: AttributedString?
    var isSample = false
    let isSaved: Bool
    let saveLabel: String
    /// The title's line height. nil keeps the card title style's 1.25.
    var titleLineHeight: CGFloat?
    let onOpen: () -> Void
    let onToggleSave: () -> Void
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Button(action: onOpen) {
                HStack(alignment: .top, spacing: 10) {
                    Monogram(initials: initials, isSample: isSample)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(title)
                            .textStyle(.cardTitle, lineHeight: titleLineHeight)
                            .foregroundStyle(Theme.navy)
                            .multilineTextAlignment(.leading)
                        Text(hospitalLine)
                            .textStyle(.small)
                            .foregroundStyle(Theme.muted)
                            .multilineTextAlignment(.leading)
                            .padding(.bottom, 3)
                        // At accessibility text sizes the badges and the date stack and wrap, so the card
                        // never grows wider than the screen.
                        let big = dynamicTypeSize.isAccessibilitySize
                        let row = big ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 6))
                        row {
                            ForEach(badges, id: \.text) { Badge(text: $0.text, kind: $0.kind) }
                            if let when {
                                Text(when).textStyle(.when).foregroundStyle(Theme.navy)
                                    .lineLimit(big ? nil : 1).minimumScaleFactor(big ? 1 : 0.8)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)

            Button(action: onToggleSave) {
                (isSaved ? Icon.bookmarkFilled : Icon.bookmark).image()
                    .foregroundStyle(Theme.navy)
                    .frame(width: Theme.minTap, height: Theme.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.top, -8)
            .padding(.trailing, -10)
            .accessibilityLabel(saveLabel)
            .accessibilityAddTraits(isSaved ? .isSelected : [])
        }
        // CSS borders sit outside the padding; the card's border is drawn inside, so add it.
        .padding(.horizontal, 12 + Theme.border)
        .padding(.vertical, 8 + Theme.border)
        .card()
    }
}

/// A closed posting as one quiet row: struck-through title, CLOSED badge, hospital.
struct ClosedRow: View {
    let title: String
    let badge: String
    let hospital: String
    var isSample = false
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text(title).font(.system(size: 13.5, weight: .bold)).strikethrough()
                    Spacer(minLength: 6)
                    if isSample { SampleTag() }
                }
                HStack(spacing: 6) {
                    Badge(text: badge, kind: .closed)
                    Text(hospital).textStyle(.rowDetail)
                }
            }
            .foregroundStyle(Theme.muted)
            .padding(.horizontal, 12)
            .padding(.vertical, 5)
            .frame(maxWidth: .infinity, minHeight: Theme.minTap, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: Theme.radius.notice).strokeBorder(Theme.line, lineWidth: Theme.border))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}
