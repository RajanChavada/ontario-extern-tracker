import SwiftUI

/// Frame: onboarding. One screen, no account, one yellow button.
struct OnboardingView: View {
    @Environment(AppModel.self) private var app
    @State private var showsHospitals = false

    private let c = Copy.block("onboarding")
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }

    /// What the home screen leads with: new postings first, then the soonest closing.
    private var preview: [HomeItem] {
        let sections = HomeSections(feed: app.feed, today: app.today, previousVisit: app.saved.previousVisitDay)
        let new = sections.newItems.filter { !$0.isPool }
        let soon = sections.closingSoon.filter { item in !new.contains { $0.id == item.id } }
        return Array((new + soon).prefix(3))
    }

    /// "One tracker. 16 hospitals. Last checked today at 7:42 a.m. ET."
    private var sub: String {
        let count = app.feed.hospitals.count
        return c("sub", ["n": count, "when": DateText.checked(app.feed.oldestCheck, today: app.today)])
    }

    /// The title with the part after its last comma marked in yellow: "before they close."
    private var title: AttributedString {
        var text = AttributedString(c("title", ["n": app.feed.hospitals.count]))
        if let comma = text.range(of: ", ", options: .backwards) {
            text[comma.upperBound...].backgroundColor = Theme.yellow
        }
        return text
    }

    private func finish() { app.router.open([], in: .openings) }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                Image(.logo).resizable().scaledToFit().frame(width: 30, height: 30).accessibilityHidden(true)
                Text(Contract.shared.brand.name).textStyle(.wordmark).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                TextLink(title: c["skip"], alignment: .trailing) { finish() }
            }
            .frame(minHeight: Theme.minTap)
            .padding(.horizontal, Theme.pad)
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Text(title).inline(29, .bold, rounded: true, lineHeight: 1.12, relativeTo: .title)
                        .accessibilityAddTraits(.isHeader)
                        .padding(.top, 18)
                        .padding(.bottom, 10)
                    Text(sub).inline(16).foregroundStyle(Theme.muted)
                    TextLink(title: c("which", ["n": app.feed.hospitals.count]), alignment: .leading) { showsHospitals.toggle() }
                    if showsHospitals {
                        Text(app.feed.hospitals.map(\.name).joined(separator: ", ")).textStyle(.small).foregroundStyle(Theme.muted)
                    }
                    openNow
                        .padding(.top, 34)
                        .background(alignment: .topTrailing) {
                            // The logo peeks out above the card, which covers its lower half.
                            Image(.logo).resizable().scaledToFit().frame(width: 92, height: 92)
                                .padding(.trailing, 22).offset(y: -12).accessibilityHidden(true)
                        }
                    VStack(alignment: .leading, spacing: 9) {
                        ForEach([c["b1"], c["b2"], c["b3"]], id: \.self) { line in
                            HStack(alignment: .top, spacing: 10) {
                                Icon.check.image(size: 13, weight: .heavy)
                                    .frame(width: 22, height: 22)
                                    .background(Circle().fill(Theme.yellow))
                                    .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
                                    .padding(.top, 1)
                                Text(line).textStyle(.lead)
                            }
                        }
                    }
                    .padding(.top, 20)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            // Pinned to the bottom, 34 pt above the screen edge, the same as the home indicator's safe area.
            VStack(spacing: 14) {
                PrimaryButton(title: c["cta"]) { finish() }
                Text(c["foot"]).textStyle(.small).foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, Theme.pad)
        }
        .screen("onboarding")
    }

    /// The sample card: what is open right now, with the same badges as the feed.
    private var openNow: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Text(c["openNow"]).inline(15, .bold, rounded: true)
                if app.feed.isSample { SampleTag() }
            }
            .padding(.bottom, 8)
            ForEach(Array(preview.enumerated()), id: \.element.id) { index, item in
                HStack(spacing: 6) {
                    if let badge = badge(item) { Badge(text: badge.text, kind: badge.kind) }
                    Text(item.posting.title).inline(13.5, .semibold).frame(maxWidth: .infinity, alignment: .leading)
                    Text(DateText.monthDay(item.posting.closesOn ?? "")).textStyle(.small).foregroundStyle(Theme.muted)
                }
                // CSS: a 1 pt top border, then padding 7 0 (7 0 2 on the last row).
                .padding(.top, 1 + 7)
                .padding(.bottom, index == preview.count - 1 ? 2 : 7)
                .overlay(alignment: .top) { Rectangle().fill(Theme.line).frame(height: 1) }
            }
        }
        // CSS padding 12 14, plus the 1.5 pt border the card draws inside.
        .padding(.horizontal, 14 + Theme.border)
        .padding(.vertical, 12 + Theme.border)
        .card()
        .accessibilityElement(children: .combine)
    }

    /// NEW for a new posting, the days-left badge for one closing soon.
    private func badge(_ item: HomeItem) -> PostingRow.BadgeItem? {
        if item.isNew { return .init(text: labels.new, kind: .new) }
        guard item.isClosingSoon, let days = item.state.daysLeft, days > 0 else { return nil }
        return .init(text: days == 1 ? labels.dayLeft : Contract.fill(labels.daysLeft, ["n": days]), kind: .soon)
    }
}

/// Text at a size the markup sets inline, padded to its CSS line box like `textStyle`.
/// A line box tighter than the font's own height (the 1.12 title) trims the space above the first line
/// and below the last, as CSS does. SwiftUI before iOS 26 cannot set lines closer than the font's height,
/// so the title's lines stay about 2 pt further apart than drawn.
private struct InlineFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    let weight: Font.Weight
    let rounded: Bool
    let lineHeight: CGFloat

    init(size: CGFloat, weight: Font.Weight, rounded: Bool, lineHeight: CGFloat, relativeTo: Font.TextStyle) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: relativeTo)
        self.weight = weight
        self.rounded = rounded
        self.lineHeight = lineHeight
    }

    func body(content: Content) -> some View {
        let uiWeight: UIFont.Weight = weight == .bold ? .bold : (weight == .semibold ? .semibold : .regular)
        var font = UIFont.systemFont(ofSize: size, weight: uiWeight)
        if rounded, let descriptor = font.fontDescriptor.withDesign(.rounded) {
            font = UIFont(descriptor: descriptor, size: size)
        }
        let extra = size * lineHeight - font.lineHeight
        return content
            .font(.system(size: size, weight: weight, design: rounded ? .rounded : .default))
            // The markup's headings and .rd text carry letter-spacing -.01em.
            .tracking(rounded ? -0.01 * size : 0)
            .lineSpacing(max(0, extra))
            .padding(.vertical, extra / 2)
    }
}

private extension View {
    func inline(_ size: CGFloat, _ weight: Font.Weight = .regular, rounded: Bool = false,
                lineHeight: CGFloat = 1.4, relativeTo: Font.TextStyle = .body) -> some View {
        modifier(InlineFont(size: size, weight: weight, rounded: rounded, lineHeight: lineHeight, relativeTo: relativeTo))
    }
}
