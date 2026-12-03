import SwiftUI

/// Frames: posting-detail, posting-detail-talent-pool, posting-detail-closed.
/// One view. The posting's type and what it is today pick the state. The apply button opens the hospital's own page.
struct PostingDetailView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let postingID: String

    private let c = Copy.block("posting")
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }
    private var posting: Posting? { app.feed.posting(postingID) }

    /// A posting that is missing from the feed reads as closed.
    var frameID: String {
        guard let posting, let state = app.displayState(posting), state.status != .closed else {
            return "posting-detail-closed"
        }
        return posting.type == .talentPool ? "posting-detail-talent-pool" : "posting-detail"
    }

    var body: some View {
        VStack(spacing: 0) {
            TopBar(onBack: { app.router.pop() }) {
                IconButton(
                    icon: app.saved.isSaved(postingID) ? .bookmarkFilled : .bookmark,
                    label: app.saved.isSaved(postingID) ? "Saved. Tap to remove" : "Save posting"
                ) { app.toggleSaved(postingID) }
            }
            if let posting, let hospital = app.feed.hospital(posting.hospitalId) {
                content(posting, hospital)
            } else {
                Spacer()
            }
        }
        .screen(frameID)
    }

    // MARK: Pieces

    private func content(_ posting: Posting, _ hospital: Hospital) -> some View {
        let closed = frameID == "posting-detail-closed"
        let pool = posting.type == .talentPool
        return VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    header(posting, hospital, closed: closed, pool: pool)
                    if closed { closedBlock(posting) } else if pool { poolBlock(posting) } else { vacancyBlock(posting) }
                    facts(posting, closed: closed, pool: pool)
                    sourceBlock(posting, hospital, closed: closed, pool: pool)
                    if !closed, !pool { sample(posting) }
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            footer(posting, hospital, closed: closed, pool: pool)
        }
    }

    private func header(_ posting: Posting, _ hospital: Hospital, closed: Bool, pool: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Monogram(initials: hospital.initials, isSample: app.feed.isSample)
                VStack(alignment: .leading, spacing: 0) {
                    Text(hospital.name).textStyle(.bodyStrong)
                    Text([hospital.city, posting.unit].compactMap { $0 }.joined(separator: " · ")).textStyle(.small).foregroundStyle(Theme.muted)
                }
            }
            Text(posting.title).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
            HStack(spacing: 6) {
                if closed {
                    Badge(text: labels.statuses["closed"] ?? "", kind: .closed)
                } else if pool {
                    Badge(text: labels.types[PostingType.talentPool.rawValue] ?? "", kind: .pool)
                    if let seen = posting.firstSeen {
                        Badge(text: Contract.fill(labels.added, ["date": DateText.monthDay(seen).uppercased()]), kind: .plain)
                    }
                } else {
                    if let seen = posting.firstSeen, let before = app.saved.previousVisitDay, seen > before {
                        Badge(text: labels.new, kind: .new)
                    }
                    if let type = labels.types[posting.type.rawValue] { Badge(text: type, kind: .plain) }
                }
                if app.feed.isSample { SampleTag() }
            }
        }
    }

    private func vacancyBlock(_ posting: Posting) -> some View {
        let state = app.displayState(posting)
        return VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(c["closingDate"]).textStyle(.label).foregroundStyle(Theme.muted)
                    Spacer(minLength: 6)
                    Text(c["fromPosting"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                }
                if let closes = posting.closesOn {
                    HStack(alignment: .firstTextBaseline) {
                        Text(DateText.full(closes)).textStyle(.sectionTitle)
                        Spacer(minLength: 6)
                        if let days = state?.daysLeft, days > 0 {
                            Text(days == 1 ? HomeCopy.shared.dayLeft : Contract.fill(HomeCopy.shared.daysLeft, ["n": days]))
                                .textStyle(.smallStrong)
                        }
                    }
                    if state?.showTimeNotStated == true {
                        let by = DateText.addDays(closes, -1).map(DateText.monthDay) ?? DateText.monthDay(closes)
                        Text(labels.timeNotStatedApp + " " + Contract.fill(labels.applyBy, ["date": by])).textStyle(.small)
                    }
                } else {
                    Text(labels.noClosingDate).textStyle(.sectionTitle)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .card()

            if let closes = posting.closesOn, let day = DateText.addDays(closes, -1) {
                InfoRow(title: c["remind"], detail: c("remindDetail", ["date": DateText.weekdayMonthDay(day)]))
                    .accessibilityElement(children: .combine)
            }
        }
    }

    private func poolBlock(_ posting: Posting) -> some View {
        Notice {
            VStack(alignment: .leading, spacing: 2) {
                Text(labels.poolBoxTitle).textStyle(.smallStrong)
                Text(labels.poolBoxBody)
            }
        }
    }

    private func closedBlock(_ posting: Posting) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(c["closedTitle"]).textStyle(.sectionTitle)
            if let closes = posting.closesOn { Text(c("closedOn", ["date": DateText.full(closes)])).textStyle(.bodyStrong) }
            Text(labels.closedBody).textStyle(.small)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .card()
    }

    private func facts(_ posting: Posting, closed: Bool, pool: Bool) -> some View {
        let rows: [(String, String)] = {
            if closed {
                return [(c["firstSeen"], posting.firstSeen.map(DateText.monthDayYear) ?? ""),
                        (c["unit"], posting.unit ?? ""),
                        (c["openTo"], posting.openTo ?? c["notListed"])]
            }
            if pool {
                return [(c["closingDate"], labels.noClosingDate),
                        (c["added"], posting.firstSeen.map(DateText.monthDayYear) ?? ""),
                        (c["openTo"], posting.openTo ?? c["notListed"])]
            }
            return [(c["openTo"], posting.openTo ?? c["notListed"])]
        }()
        return RowGroup {
            ForEach(Array(rows.filter { !$0.1.isEmpty }.enumerated()), id: \.offset) { index, row in
                if index > 0 { RowDivider() }
                InfoRow(title: row.0) { Text(row.1).textStyle(.row).multilineTextAlignment(.trailing) }
            }
        }
    }

    /// The source, the day it was first seen, and the last-checked stamp. The stamp is always shown.
    private func sourceBlock(_ posting: Posting, _ hospital: Hospital, closed: Bool, pool: Bool) -> some View {
        let stamp = Contract.fill(labels.lastChecked, ["when": DateText.checked(posting.lastChecked, today: app.today)])
        let tail = pool
            ? c("poolStamp", ["date": DateText.monthDay(posting.firstSeen ?? "")])
            : (closed ? c["stayUp"] : labels.finalWord)
        return VStack(alignment: .leading, spacing: 2) {
            Text("\(c["source"]): \(posting.sourceURL.replacingOccurrences(of: "https://", with: ""))").textStyle(.tiny)
            Text("\(stamp). \(tail)").textStyle(.tiny)
            TextLink(title: c["somethingWrong"], style: .small) {
                if let url = URL(string: "mailto:\(Contract.shared.brand.contactEmail)") { openURL(url) }
            }
        }
        .foregroundStyle(Theme.muted)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func sample(_ posting: Posting) -> some View {
        if let set = app.publicSet(for: .posting(id: posting.id)), set.isShowable, let first = set.shownFree.first {
            let locked = app.hasPass ? 0 : set.lockedCount
            VStack(alignment: .leading, spacing: 6) {
                SectionHeader(title: c("freeSample", ["free": set.shownFree.count, "total": set.total]))
                PracticeLabel()
                QuestionRow(question: first, isSample: set.info.isSample)
                TextLink(title: c("seeAllFree", ["n": set.shownFree.count]), style: .small) {
                    app.router.push(.questions(.posting(id: posting.id), startAtLocked: false))
                }
                if locked > 0 {
                    Button { app.router.push(.questions(.posting(id: posting.id), startAtLocked: true)) } label: {
                        InfoRow(title: c("moreWithPass", ["n": locked])) { LockTile() } trailing: {
                            Badge(text: PassBadge.text, kind: .pass)
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(12)
            .card()
        }
    }

    // MARK: Bottom button

    private func footer(_ posting: Posting, _ hospital: Hospital, closed: Bool, pool: Bool) -> some View {
        VStack(spacing: 4) {
            if closed {
                Button(labels.closedAction) {}.buttonStyle(PrimaryButtonStyle()).disabled(true).opacity(0.5)
                SecondaryButton(title: c("seeOpenAt", ["hospital": hospital.shortName])) { app.router.open([], in: .openings) }
            } else {
                let host = posting.applyHost ?? labels.applyOnFallbackHost
                PrimaryButton(title: Contract.fill(pool ? labels.joinPoolApp : labels.applyOn, ["host": host]), trailing: .external) {
                    if let link = posting.applyLink { openURL(link) }
                }
                .disabled(posting.applyLink == nil)
                Text(labels.applyNote).textStyle(.tiny).foregroundStyle(Theme.muted)
            }
        }
        .padding(.horizontal, Theme.pad).padding(.bottom, 8)
    }
}
