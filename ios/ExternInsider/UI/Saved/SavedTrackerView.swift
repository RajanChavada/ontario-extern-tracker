import SwiftUI

/// Frame: saved-tracker. Saving and marking Applied are free. Interview and offer stages are part of the pass.
/// Spacing follows the frame's markup (screens-v3.1.html, figure A14).
struct SavedTrackerView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    private let c = Copy.block("saved")
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }

    private var items: [Posting] {
        app.feed.postings.filter { app.saved.isSaved($0.id) }.sorted { ($0.closesOn ?? "9999") < ($1.closesOn ?? "9999") }
    }

    /// The one yellow button goes to the open vacancy that closes soonest.
    private var applyID: String? {
        items.first { $0.type != .talentPool && app.displayState($0)?.status == .open && $0.applyLink != nil }?.id
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(c["title"]).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 6)
                    if !items.isEmpty {
                        Text(c("count", ["n": items.count])).textStyle(.small).foregroundStyle(Theme.muted)
                    }
                }
                .frame(minHeight: Theme.minTap)
                if items.isEmpty {
                    Text(c["empty"]).textStyle(.body)
                } else {
                    ForEach(items) { posting in card(posting).padding(.bottom, 9) }
                    if !app.hasPass { passRow.padding(.top, 4) }
                    Text(c["freeNote"])
                        .textStyle(.tiny)
                        .foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)
                }
            }
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 16)
        }
        .screen("saved-tracker")
    }

    private func stageTitle(_ stage: TrackerStage) -> String { stage.rawValue.capitalized }

    private func isClosingSoon(_ state: DisplayState?) -> Bool {
        state?.daysLeft.map { (0...HomeCopy.shared.closingSoonDays).contains($0) } ?? false
    }

    private func line(_ posting: Posting, _ hospital: Hospital, soon: Bool) -> String {
        var parts = [hospital.shortName]
        if posting.type == .talentPool || posting.closesOn == nil {
            parts.append(c["noClosing"])
        } else if let closes = posting.closesOn {
            parts.append(c("closes", ["date": soon ? DateText.weekdayMonthDay(closes) : DateText.monthDay(closes)]))
        }
        if app.saved.stage(posting.id) == .applied { parts.append(c("applied", ["date": DateText.monthDay(app.today)])) }
        return parts.joined(separator: " · ")
    }

    /// `.card` padding 10 12: tile, title and hospital line, the badge stack, the stages, and on one card the apply button.
    private func card(_ posting: Posting) -> some View {
        let hospital = app.feed.hospital(posting.hospitalId)
        let state = app.displayState(posting)
        let soon = isClosingSoon(state)
        return VStack(alignment: .leading, spacing: 0) {
            Button { app.router.push(.posting(id: posting.id)) } label: {
                HStack(alignment: .top, spacing: 10) {
                    Monogram(initials: hospital?.initials ?? "")
                    VStack(alignment: .leading, spacing: 0) {
                        Text(posting.title).textStyle(.cardTitle).tracking(-0.155).multilineTextAlignment(.leading)
                        if let hospital {
                            // The hospital line sits in the page's 21 pt line box (15 px text at line-height 1.4).
                            Text(line(posting, hospital, soon: soon))
                                .textStyle(.small, lineHeight: 1.68)
                                .foregroundStyle(Theme.muted)
                                .multilineTextAlignment(.leading)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    VStack(alignment: .trailing, spacing: 3) {
                        if posting.type == .talentPool {
                            Badge(text: labels.types[PostingType.talentPool.rawValue] ?? "", kind: .pool)
                        } else if let days = state?.daysLeft, days > 0 {
                            Badge(text: days == 1 ? labels.dayLeft : Contract.fill(labels.daysLeft, ["n": days]), kind: soon ? .soon : .plain)
                        }
                        if app.feed.isSample { SampleTag() }
                    }
                }
                .frame(minHeight: Theme.minTap, alignment: .top)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 4) {
                    ForEach(TrackerStage.allCases, id: \.self) { option in stage(option, posting) }
                }
            }
            .padding(.top, 8)

            if posting.id == applyID, let link = posting.applyLink {
                Button { openURL(link) } label: {
                    HStack(spacing: 8) {
                        Text(Contract.fill(labels.applyOn, ["host": posting.applyHost ?? labels.applyOnFallbackHost]))
                        Icon.external.image()
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(PrimaryButtonStyle(small: true))
                .padding(.top, 10)
            }
        }
        .padding(.horizontal, 12 + Theme.border)
        .padding(.vertical, 10 + Theme.border)
        .card()
    }

    /// `.stage`: 30 pt tall. Done stages are navy with a tick, pass stages are dashed with a lock until the pass is bought.
    private func stage(_ option: TrackerStage, _ posting: Posting) -> some View {
        let current = app.saved.stage(posting.id) ?? .saved
        let all = TrackerStage.allCases
        let done = (all.firstIndex(of: option) ?? 0) <= (all.firstIndex(of: current) ?? 0)
        let locked = option.needsPass && !app.hasPass
        return Button { choose(option, for: posting.id) } label: {
            HStack(spacing: 3) {
                if locked {
                    Icon.lock.image(size: 12, weight: .bold)
                } else if done {
                    Icon.check.image(size: 12, weight: .heavy)
                }
                Text(stageTitle(option)).textStyle(.badge).lineLimit(1)
            }
            .foregroundStyle(locked ? Theme.muted : (done ? Theme.white : Theme.navy))
            .padding(.horizontal, 7 + Theme.border)
            .frame(height: 30)
            .background(Capsule().fill(locked ? Color.clear : (done ? Theme.navy : Theme.white)))
            .overlay(
                Capsule().strokeBorder(locked ? Theme.muted : Theme.navy,
                                       style: StrokeStyle(lineWidth: Theme.border, dash: locked ? [3, 3] : []))
            )
            // A 44 pt tap target around the 30 pt chip, without changing its layout.
            .padding(.vertical, 7)
            .contentShape(Rectangle())
            .padding(.vertical, -7)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(done ? .isSelected : [])
    }

    private func choose(_ stage: TrackerStage, for id: String) {
        if stage.needsPass && !app.hasPass {
            app.router.push(.pass(from: .savedRow))
        } else {
            app.saved.setStage(stage, for: id)
        }
    }

    /// `.set` row: lock tile, title with its detail line, PASS badge.
    private var passRow: some View {
        Button { app.router.push(.pass(from: .savedRow)) } label: {
            HStack(spacing: 10) {
                LockTile()
                VStack(alignment: .leading, spacing: 0) {
                    Text(c["passRow"]).textStyle(.row)
                    Text(c["passRowDetail"]).textStyle(.rowDetail, lineHeight: 1.25).foregroundStyle(Theme.muted)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                Badge(text: PassBadge.text, kind: .pass)
            }
            .padding(.vertical, 5)
            .frame(minHeight: Theme.minTap)
            .padding(.horizontal, 14 + Theme.border)
            .padding(.vertical, Theme.border)
            .box(fill: Theme.white)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}
