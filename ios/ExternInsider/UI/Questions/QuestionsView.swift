import SwiftUI

/// Frames: questions-free-sample, questions-locked (the same screen scrolled to the locked rows), questions-not-generated.
/// Free questions show their text. Locked ones show a category and a count only.
struct QuestionsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let target: QuestionsTarget
    let startAtLocked: Bool

    private let c = Copy.block("questions")
    private var qc: Contract.Questions { Contract.shared.questions }
    private var set: PublicSet? { app.publicSet(for: target).flatMap { $0.isShowable ? $0 : nil } }

    private var hospitalID: String {
        switch target {
        case .hospital(let id): id
        case .posting(let id): app.feed.posting(id)?.hospitalId ?? ""
        }
    }
    private var hospitalName: String { app.feed.hospital(hospitalID)?.shortName ?? "" }

    var frameID: String {
        guard set != nil else { return "questions-not-generated" }
        return startAtLocked ? "questions-locked" : "questions-free-sample"
    }

    var body: some View {
        VStack(spacing: 0) {
            TopBar(title: c["title"], onBack: { app.router.pop() })
            if let set { content(set) } else { notGenerated }
        }
        .screen(frameID)
    }

    private func heading(_ set: PublicSet) -> some View {
        HStack(spacing: 8) {
            Text(set.info.title).textStyle(.bodyStrong)
            Spacer(minLength: 6)
            if set.info.isSample { SampleTag() }
        }
    }

    // MARK: A set

    private func content(_ set: PublicSet) -> some View {
        let date = DateText.monthDayYear(set.info.generatedOn)
        let locked = app.hasPass ? 0 : set.lockedCount
        return VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        heading(set)
                        PracticeLabel(detail: startAtLocked
                            ? c("countsLine", ["date": date, "total": set.total, "free": set.shownFree.count, "locked": set.lockedCount])
                            : c("generatedLine", ["date": date]))

                        if !startAtLocked {
                            HStack {
                                SectionHeader(title: c("freeHeader", ["free": set.shownFree.count, "total": set.total]))
                                if locked > 0 { Badge(text: c("lockedBadge", ["n": locked]), kind: .plain) }
                            }
                            ForEach(set.shownFree) { question in
                                QuestionRow(question: question, isSample: set.info.isSample)
                                RowDivider()
                            }
                        }

                        if locked > 0 {
                            SectionHeader(title: c("lockedHeader", ["n": locked])).id("locked")
                            RowGroup {
                                ForEach(Array(set.locked.enumerated()), id: \.offset) { index, summary in
                                    if index > 0 { RowDivider() }
                                    LockedRow(summary: summary) { app.router.push(.pass(from: .lockedRow)) }
                                }
                            }
                        }

                        hospitalWide(set)
                        sources(set)
                    }
                    .padding(.horizontal, Theme.pad)
                    .padding(.bottom, 16)
                }
                .onAppear { if startAtLocked { proxy.scrollTo("locked", anchor: .top) } }
            }
            footer(set, locked: locked)
        }
    }

    @ViewBuilder
    private func hospitalWide(_ set: PublicSet) -> some View {
        if set.info.scope != .hospital, let wide = app.publicSet(for: .hospital(id: set.info.hospitalId)), wide.isShowable {
            SectionHeader(title: c("alsoFor", ["hospital": hospitalName.uppercased()]))
            Button { app.router.push(.questions(.hospital(id: wide.info.hospitalId), startAtLocked: false)) } label: {
                InfoRow(title: c["hospitalWide"],
                        detail: c("hospitalWideLine", ["total": wide.total, "free": wide.shownFree.count, "locked": wide.lockedCount])) {
                    RowAction(title: c["open"])
                }
            }
            .buttonStyle(.plain)
        }
    }

    private func sources(_ set: PublicSet) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                SectionHeader(title: c["sourcedHeader"])
                if set.info.isSample { SampleTag(text: "SAMPLE LINKS") }
            }
            Text(set.info.sources.map(\.title).joined(separator: ", ")).textStyle(.small)
            Text(Contract.bold(qc.howMadeLead) + AttributedString(" " + Contract.fill(qc.howMade, ["hospital": hospitalName])))
                .textStyle(.small).foregroundStyle(Theme.muted)
        }
    }

    @ViewBuilder
    private func footer(_ set: PublicSet, locked: Int) -> some View {
        if app.hasPass {
            PrimaryButton(title: c["setTitle"]) { app.router.push(.practiceSet(setID: set.id)) }
                .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        } else if locked > 0 {
            VStack(spacing: 4) {
                PrimaryButton(title: c["seePass"]) { app.router.push(.pass(from: .lockedRow)) }
                Text(c("seePassNote", ["n": locked])).textStyle(.tiny).foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
    }

    // MARK: Nothing generated

    private var notGenerated: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(postingTitle).textStyle(.bodyStrong)
                        Spacer(minLength: 6)
                        if app.feed.isSample { SampleTag() }
                    }
                    Text(Contract.fill(qc.notGeneratedTitle, ["hospital": hospitalName])).textStyle(.screenTitle)
                    Text(c["notGeneratedBody"]).textStyle(.body)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(c["status"]).textStyle(.label).foregroundStyle(Theme.muted)
                        Badge(text: qc.notGeneratedBadge, kind: .closed)
                        Text(c("notGeneratedLater", ["hospital": hospitalName, "min": qc.minSetSize])).textStyle(.small)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .box()
                    Text(c["notGeneratedPosting"]).textStyle(.small).foregroundStyle(Theme.muted)
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 4) {
                PrimaryButton(title: qc.guideButton) { openURL(guideURL) }
                SecondaryButton(title: c["backToPosting"]) { app.router.pop() }
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
    }

    private var postingTitle: String {
        switch target {
        case .posting(let id): app.feed.posting(id).map { "\(hospitalName) · \($0.title)" } ?? hospitalName
        case .hospital: hospitalName
        }
    }

    private var guideURL: URL {
        let site = Contract.shared.brand.site
        return URL(string: site.hasPrefix("http") ? site + "/guide" : "https://" + site + "/guide") ?? URL(string: "https://example.com")!
    }
}
