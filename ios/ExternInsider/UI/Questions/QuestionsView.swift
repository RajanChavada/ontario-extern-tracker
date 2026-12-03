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

    // MARK: A set

    private func content(_ set: PublicSet) -> some View {
        let date = DateText.monthDayYear(set.info.generatedOn)
        let locked = app.hasPass ? 0 : set.lockedCount
        return VStack(spacing: 0) {
            // The label stays pinned while the list scrolls.
            QuestionsView.setHeader(Self.setLine(set.info, hospital: hospitalName), isSample: set.info.isSample,
                                    detail: startAtLocked
                                        ? c("countsLine", ["date": date, "total": set.total, "free": set.shownFree.count, "locked": set.lockedCount])
                                        : c("generatedLine", ["date": date]))
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        if !startAtLocked {
                            FrameKit.Lab(text: c("freeHeader", ["free": set.shownFree.count, "total": set.total])) {
                                if locked > 0 { FrameKit.labText(c("lockedBadge", ["n": locked])) }
                            }
                            VStack(spacing: 0) {
                                ForEach(Array(set.shownFree.enumerated()), id: \.element.id) { index, question in
                                    if index > 0 { RowDivider() }
                                    QuestionRow(question: question, isSample: set.info.isSample, spacing: 0)
                                }
                            }
                            .padding(.horizontal, 14 + Theme.border)
                            .padding(.vertical, Theme.border)
                            .background(CardBackground(radius: Theme.radius.box, shadow: nil))
                        }

                        if locked > 0 {
                            FrameKit.Lab(text: c("lockedHeader", ["n": locked])).id("locked")
                            FrameKit.SetGroup {
                                ForEach(Array(set.locked.enumerated()), id: \.offset) { index, summary in
                                    lockedRow(summary, divider: index < set.locked.count - 1)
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

    /// A locked group: the lock tile, a category and a count, and the PASS badge. Opens the pass screen.
    private func lockedRow(_ summary: LockedSummary, divider: Bool) -> some View {
        let copy = qc.categories[summary.category.rawValue]
        let unit = copy.map { summary.count == 1 ? $0.unit.first : $0.unit.last } ?? nil
        return Button { app.router.push(.pass(from: .lockedRow)) } label: {
            FrameKit.SetRow(title: copy?.locked ?? "", detail: Contract.fill(qc.lockedMore, ["count": summary.count, "unit": unit ?? ""]),
                            divider: divider) {
                LockTile()
            } trailing: {
                Badge(text: PassBadge.text, kind: .pass)
            }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func hospitalWide(_ set: PublicSet) -> some View {
        if set.info.scope != .hospital, let wide = app.publicSet(for: .hospital(id: set.info.hospitalId)), wide.isShowable {
            FrameKit.Lab(text: c("alsoFor", ["hospital": hospitalName]))
            FrameKit.SetGroup {
                Button { app.router.push(.questions(.hospital(id: wide.info.hospitalId), startAtLocked: false)) } label: {
                    FrameKit.SetRow(title: c["hospitalWide"],
                                    detail: c("hospitalWideLine", ["total": wide.total, "free": wide.shownFree.count, "locked": wide.lockedCount]),
                                    divider: false) {
                        FrameKit.Go(title: c["open"])
                    }
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func sources(_ set: PublicSet) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                FrameKit.Lab(text: c["sourcedHeader"], top: 0, bottom: 4, inset: 0) {
                    if set.info.isSample { SampleTag(text: "SAMPLE LINKS") }
                }
                Text(Self.sourceList(set.info.sources, capitalized: true))
                    .textStyle(.tiny).foregroundStyle(Theme.muted).tint(Theme.ink)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12 + Theme.border)
            .padding(.vertical, 9 + Theme.border)
            .box()
            .padding(.top, 10)
            Text(Self.howMade(qc.howMadeLead, Contract.fill(qc.howMade, ["hospital": hospitalName])))
                .textStyle(.tiny).foregroundStyle(Theme.muted)
                .padding(.top, 8)
        }
    }

    @ViewBuilder
    private func footer(_ set: PublicSet, locked: Int) -> some View {
        if app.hasPass {
            FrameKit.Sticky {
                PrimaryButton(title: c["setTitle"]) { app.router.push(.practiceSet(setID: set.id)) }
            }
        } else if locked > 0 {
            FrameKit.Sticky {
                VStack(spacing: 0) {
                    PrimaryButton(title: c["seePass"]) { app.router.push(.pass(from: .lockedRow)) }
                    Text(c("seePassNote", ["n": locked])).textStyle(.tiny).foregroundStyle(Theme.muted)
                        .multilineTextAlignment(.center)
                        .padding(.top, 8)
                }
            }
        }
    }

    // MARK: Nothing generated

    private var notGenerated: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    QuestionsView.postingLine(postingTitle, isSample: app.feed.isSample)
                    VStack(spacing: 0) {
                        Image("Logo").resizable().scaledToFit().frame(width: 88, height: 88).accessibilityHidden(true)
                        FrameKit.markedTitle(Contract.fill(qc.notGeneratedTitle, ["hospital": hospitalName]), marked: "yet.")
                            .padding(.top, 12)
                            .padding(.bottom, 8)
                        Text(c["notGeneratedBody"]).textStyle(.body).foregroundStyle(Theme.muted)
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 36)

                    VStack(alignment: .leading, spacing: 0) {
                        HStack {
                            Text(c["status"]).textStyle(.bodyStrong)
                            Spacer(minLength: 6)
                            Badge(text: qc.notGeneratedBadge, kind: .pool)
                        }
                        Text(c("notGeneratedLater", ["hospital": hospitalName, "min": qc.minSetSize]))
                            .textStyle(.small).foregroundStyle(Theme.muted)
                            .padding(.top, 6)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14 + Theme.border)
                    .padding(.vertical, 12 + Theme.border)
                    .box()
                    .padding(.top, 20)

                    Text(c["notGeneratedPosting"]).textStyle(.small).foregroundStyle(Theme.muted)
                        .padding(.top, 12)
                }
                .padding(.horizontal, Theme.pad)
                .padding(.top, 6)
                .padding(.bottom, 16)
            }
            FrameKit.Sticky {
                VStack(spacing: 0) {
                    PrimaryButton(title: qc.guideButton) { openURL(guideURL) }
                    TextLink(title: c["backToPosting"]) { app.router.pop() }
                        .padding(.top, 2)
                }
            }
        }
    }

    private var postingTitle: String {
        switch target {
        case .posting(let id): app.feed.posting(id).map { "\(hospitalName) · \($0.title)" } ?? hospitalName
        case .hospital: hospitalName
        }
    }

    /// The site's guides page. There is no interview guide yet (open item O-016), so the button names the guides
    /// that exist instead of linking to a page that does not.
    private var guideURL: URL {
        let site = Contract.shared.brand.site
        return URL(string: site.hasPrefix("http") ? site + "/guides" : "https://" + site + "/guides") ?? URL(string: "https://example.com")!
    }
}

// MARK: Pieces the practice set shares

extension QuestionsView {
    /// "Sunnybrook · Clinical Extern, Medicine". A hospital-wide set's title already names the hospital.
    static func setLine(_ info: SetInfo, hospital: String) -> String {
        info.scope == .hospital ? info.title : "\(hospital) · \(info.title)"
    }

    /// The muted posting line with its SAMPLE tag: `p.small.muted.row`.
    static func postingLine(_ text: String, isSample: Bool) -> some View {
        HStack(spacing: 6) {
            Text(text).textStyle(.small).foregroundStyle(Theme.muted)
            if isSample { SampleTag() }
        }
    }

    /// The pinned top of a set: the posting line, then the practice label (`.plabel`) with its detail line.
    static func setHeader(_ line: String, isSample: Bool, detail: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            postingLine(line, isSample: isSample)
            VStack(alignment: .leading, spacing: 0) {
                Text(Contract.shared.questions.label).fontWeight(.bold).textStyle(.chip)
                Text(detail).textStyle(.tiny).foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12 + Theme.border)
            .padding(.vertical, 7 + Theme.border)
            .background(CardBackground(fill: Theme.tint, radius: Theme.radius.input, shadow: nil))
            .accessibilityElement(children: .combine)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, Theme.pad)
        .padding(.top, 6)
    }

    /// "the posting on sunnybrook.ca, its careers page, and standard interview formats such as STAR." Each source links to its page.
    static func sourceList(_ sources: [QuestionSource], capitalized: Bool) -> AttributedString {
        var out = AttributedString()
        for (index, source) in sources.enumerated() {
            if index > 0 { out += AttributedString(index == sources.count - 1 ? ", and " : ", ") }
            var piece = AttributedString(index == 0 && capitalized ? source.label.prefix(1).uppercased() + source.label.dropFirst() : source.label)
            if let url = URL(string: source.url) {
                piece.link = url
                piece.foregroundColor = Theme.ink
                piece.underlineStyle = .single
            }
            out += piece
        }
        return out + AttributedString(".")
    }

    /// "How these were made:" in navy bold, then the sentence.
    static func howMade(_ lead: String, _ text: String) -> AttributedString {
        var bold = Contract.bold(lead)
        bold.foregroundColor = Theme.navy
        return bold + AttributedString(" " + text)
    }
}
