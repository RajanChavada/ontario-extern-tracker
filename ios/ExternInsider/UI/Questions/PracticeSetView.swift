import SwiftUI

/// Frame: practice-set. The full set, open with the pass. There is no answer key.
struct PracticeSetView: View {
    @Environment(AppModel.self) private var app
    let setID: String

    private let c = Copy.block("questions")
    private var qc: Contract.Questions { Contract.shared.questions }

    var body: some View {
        VStack(spacing: 0) {
            // `.nav.between`: the title sits midway between the back button and the badge.
            HStack(spacing: 6) {
                IconButton(icon: .back, label: "Back") { app.router.pop() }
                Spacer(minLength: 0)
                Text(c["setTitle"]).textStyle(.navTitle).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                if app.hasPass { Badge(text: Copy.block("pass")["passActive"], kind: .pass) }
            }
            .frame(minHeight: 48)
            .padding(.horizontal, Theme.pad)
            if let set = app.fullSet(setID) { content(set) } else { Spacer() }
        }
        .screen("practice-set")
        .task { await app.loadFullSets() }
    }

    /// "**12 questions:** 7 behavioural · 3 scenarios · 2 prioritization"
    private func summary(_ set: QuestionSet) -> AttributedString {
        let parts = QuestionCategory.allCases.compactMap { category -> String? in
            let n = set.questions.filter { $0.category == category }.count
            guard n > 0, let chip = qc.categories[category.rawValue]?.chip else { return nil }
            return "\(n) \(chip.lowercased())"
        }
        return Contract.bold("\(set.questions.count) questions:") + AttributedString(" " + parts.joined(separator: " · "))
    }

    private func content(_ set: QuestionSet) -> some View {
        let hospital = app.feed.hospital(set.info.hospitalId)?.shortName ?? ""
        let total = set.questions.count
        let general = set.info.scope == .general
        return VStack(spacing: 0) {
            QuestionsView.setHeader(QuestionsView.setLine(set.info, hospital: hospital), isSample: set.info.isSample,
                                    detail: general
                                        ? c("openWithPassGeneral", ["total": total])
                                        : c("openWithPass", ["date": DateText.monthDayYear(set.info.generatedOn), "total": total]))
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(summary(set)).textStyle(.small)
                            .padding(.horizontal, 2)
                            .padding(.vertical, 8)
                        ForEach(Array(set.questions.enumerated()), id: \.element.id) { index, question in
                            QuestionCard(question: question, position: c("of", ["i": index + 1, "n": total]), isSample: set.info.isSample)
                                .id(index)
                                .padding(.bottom, 8)
                        }
                        sourcesLine(set)
                        Text(QuestionsView.howMade(qc.howMadeLead, general ? qc.howMadeGeneral + " " + qc.noAnswerKey : Contract.fill(qc.howMadeShort, ["hospital": hospital])))
                            .textStyle(.tiny).foregroundStyle(Theme.muted)
                            .padding(.top, 6)
                    }
                    .padding(.horizontal, Theme.pad)
                    .padding(.bottom, 16)
                }
                FrameKit.Sticky {
                    PrimaryButton(title: c("start", ["total": total])) { withAnimation { proxy.scrollTo(0, anchor: .top) } }
                }
            }
        }
    }

    /// "**Sourced from:** the posting on sunnybrook.ca, ... SAMPLE LINKS", one muted paragraph.
    private func sourcesLine(_ set: QuestionSet) -> some View {
        var lead = Contract.bold(qc.sourcedFromLead)
        lead.foregroundColor = Theme.navy
        var text = Text(lead + AttributedString(" ") + QuestionsView.sourceList(set.info.sources, capitalized: false))
        if set.info.isSample {
            text = text + Text("  SAMPLE LINKS").font(.system(size: 8.5, weight: .heavy)).tracking(0.68)
        }
        return text.textStyle(.tiny).foregroundStyle(Theme.muted).tint(Theme.ink)
    }
}

/// `.card.qcard`: one open question with its type badge, position, the question, its exercise, its tips and its source.
private struct QuestionCard: View {
    let question: Question
    let position: String
    let isSample: Bool

    private var qc: Contract.Questions { Contract.shared.questions }

    /// "**Exercise:** Answer in four parts..."
    private var exercise: AttributedString? {
        guard let text = qc.formats[question.format.rawValue]?.exercise else { return nil }
        let full = Copy.block("questions")("exercise", ["text": text])
        return Contract.bold(String(full.dropLast(text.count)).trimmingCharacters(in: .whitespaces)) + AttributedString(" " + text)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Badge(text: (qc.categories[question.category.rawValue]?.type ?? "").uppercased())
                Spacer(minLength: 6)
                Text(position).textStyle(.tiny).foregroundStyle(Theme.muted)
                if isSample { SampleTag() }
            }
            // `.qcard .q` is 14 pt with a 19.6 pt line; the closest style is 14.5 pt, so keep the 19.6 pt line.
            Text(question.prompt).textStyle(.row, lineHeight: 1.35).padding(.top, 5)
            if let exercise { Text(exercise).textStyle(.small).padding(.top, 5) }
            if let tips = question.tips, !tips.isEmpty {
                Text(Copy.block("questions")["tipsHeader"].uppercased()).textStyle(.label).tracking(0.69).foregroundStyle(Theme.muted)
                    .padding(.top, 8)
                ForEach(Array(tips.enumerated()), id: \.offset) { _, tip in
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("•")
                        Text(tip)
                    }
                    .textStyle(.small)
                    .padding(.top, 3)
                }
            }
            Text("\(qc.sourcedFromLead) \(question.from.note)")
                .textStyle(.tiny).foregroundStyle(Theme.muted)
                .padding(.top, 4)
        }
        .foregroundStyle(Theme.navy)
        .frame(maxWidth: .infinity, alignment: .leading)
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 12 + Theme.border)
        .padding(.vertical, 9 + Theme.border)
        .card()
        .accessibilityElement(children: .combine)
    }
}
