import SwiftUI

/// Frame: onboarding. One screen, no account, one yellow button.
struct OnboardingView: View {
    @Environment(AppModel.self) private var app
    @State private var showsHospitals = false

    private let c = Copy.block("onboarding")
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }

    private var preview: [Posting] {
        app.feed.postings
            .filter { $0.type != .talentPool && app.displayState($0)?.status == .open && $0.closesOn != nil }
            .sorted { ($0.closesOn ?? "") < ($1.closesOn ?? "") }
            .prefix(3).map { $0 }
    }

    private func finish() { app.router.open([], in: .openings) }

    var body: some View {
        let count = app.feed.hospitals.count
        return VStack(spacing: 0) {
            HStack {
                Image(.logo).resizable().scaledToFit().frame(width: 32, height: 32).accessibilityHidden(true)
                Text(Contract.shared.brand.name).textStyle(.wordmark).accessibilityAddTraits(.isHeader)
                Spacer()
                TextLink(title: c["skip"]) { finish() }
            }
            .frame(minHeight: Theme.minTap)
            .padding(.horizontal, Theme.pad)
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(c("title", ["n": count])).textStyle(.heroTitle)
                    Text(c("sub", ["n": count, "when": DateText.checked(app.feed.oldestCheck, today: app.today).lowercased()])).textStyle(.body)
                    TextLink(title: c("which", ["n": count]), style: .small) { showsHospitals.toggle() }
                    if showsHospitals {
                        Text(app.feed.hospitals.map(\.name).joined(separator: ", ")).textStyle(.small).foregroundStyle(Theme.muted)
                    }
                    openNow
                    ForEach([c["b1"], c["b2"], c["b3"]], id: \.self) { line in
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Icon.check.image(size: 14, weight: .bold)
                            Text(line).textStyle(.body)
                        }
                    }
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 4) {
                PrimaryButton(title: c["cta"]) { finish() }
                Text(c["foot"]).textStyle(.tiny).foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
        .screen("onboarding")
    }

    private var openNow: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(c["openNow"]).textStyle(.label)
                if app.feed.isSample { SampleTag() }
            }
            ForEach(preview) { posting in
                HStack {
                    Text(posting.title).textStyle(.smallStrong)
                    Spacer(minLength: 6)
                    Text(DateText.monthDay(posting.closesOn ?? "")).textStyle(.small)
                }
                .frame(minHeight: 32)
            }
        }
        .padding(12)
        .card()
        .accessibilityElement(children: .combine)
    }
}
