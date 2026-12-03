import SwiftUI

/// Frame: saved-tracker. Saving and marking Applied are free. Interview and offer stages are part of the pass.
struct SavedTrackerView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    private let c = Copy.block("saved")
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }

    private var items: [Posting] {
        app.feed.postings.filter { app.saved.isSaved($0.id) }.sorted { ($0.closesOn ?? "9999") < ($1.closesOn ?? "9999") }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                ScreenTitle(text: c["title"])
                if items.isEmpty {
                    Text(c["empty"]).textStyle(.body)
                } else {
                    Text(c("count", ["n": items.count])).textStyle(.small).foregroundStyle(Theme.muted)
                    ForEach(items) { posting in card(posting) }
                    passRow
                    Text(c["freeNote"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                }
            }
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 16)
        }
        .screen("saved-tracker")
    }

    private func stageTitle(_ stage: TrackerStage) -> String { stage.rawValue.capitalized }

    private func line(_ posting: Posting, _ hospital: Hospital) -> String {
        var parts = [hospital.shortName]
        if posting.type == .talentPool || posting.closesOn == nil {
            parts.append(c["noClosing"])
        } else if let closes = posting.closesOn {
            parts.append(c("closes", ["date": DateText.monthDay(closes)]))
        }
        if app.saved.stage(posting.id) == .applied { parts.append(c("applied", ["date": DateText.monthDay(app.today)])) }
        return parts.joined(separator: " · ")
    }

    private func card(_ posting: Posting) -> some View {
        let hospital = app.feed.hospital(posting.hospitalId)
        let state = app.displayState(posting)
        let stage = app.saved.stage(posting.id) ?? .saved
        return VStack(alignment: .leading, spacing: 8) {
            Button { app.router.push(.posting(id: posting.id)) } label: {
                HStack(alignment: .top, spacing: 10) {
                    Monogram(initials: hospital?.initials ?? "", isSample: app.feed.isSample)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(posting.title).textStyle(.bodyStrong).multilineTextAlignment(.leading)
                        if let hospital { Text(line(posting, hospital)).textStyle(.small).foregroundStyle(Theme.muted) }
                        HStack(spacing: 6) {
                            if posting.type == .talentPool {
                                Badge(text: labels.types[PostingType.talentPool.rawValue] ?? "", kind: .pool)
                            } else if let days = state?.daysLeft, days > 0 {
                                Badge(text: days == 1 ? labels.dayLeft : Contract.fill(labels.daysLeft, ["n": days]), kind: .soon)
                            }
                            if app.feed.isSample { SampleTag() }
                        }
                    }
                    Spacer(minLength: 0)
                }
                .frame(minHeight: Theme.minTap)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(TrackerStage.allCases, id: \.self) { option in
                        Chip(title: stageTitle(option), isOn: stage == option) { choose(option, for: posting.id) }
                    }
                }
            }
            if posting.type != .talentPool, state?.status == .open, let link = posting.applyLink {
                TextLink(title: Contract.fill(labels.applyOn, ["host": posting.applyHost ?? labels.applyOnFallbackHost]), style: .small) {
                    openURL(link)
                }
            }
        }
        .padding(12)
        .card()
    }

    private func choose(_ stage: TrackerStage, for id: String) {
        if stage.needsPass && !app.hasPass {
            app.router.push(.pass(from: .savedRow))
        } else {
            app.saved.setStage(stage, for: id)
        }
    }

    private var passRow: some View {
        Button { app.router.push(.pass(from: .savedRow)) } label: {
            InfoRow(title: c["passRow"], detail: c["passRowDetail"]) { LockTile() } trailing: {
                Badge(text: PassBadge.text, kind: .pass)
            }
            .padding(.horizontal, 12)
            .box()
        }
        .buttonStyle(.plain)
        .opacity(app.hasPass ? 0 : 1)
        .frame(height: app.hasPass ? 0 : nil)
    }
}
