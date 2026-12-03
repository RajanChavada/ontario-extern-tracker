import SwiftUI

/// Frame: practice-set. The full set, open with the pass. There is no answer key.
struct PracticeSetView: View {
    @Environment(AppModel.self) private var app
    let setID: String

    private let c = Copy.block("questions")
    private var qc: Contract.Questions { Contract.shared.questions }

    var body: some View {
        VStack(spacing: 0) {
            TopBar(title: c["setTitle"], onBack: { app.router.pop() }) {
                if app.hasPass { Badge(text: Copy.block("pass")["passActive"], kind: .pass) }
            }
            if let set = app.fullSet(setID) { content(set) } else { Spacer() }
        }
        .screen("practice-set")
        .task { await app.loadFullSets() }
    }

    private func summary(_ set: QuestionSet) -> String {
        let parts = QuestionCategory.allCases.compactMap { category -> String? in
            let n = set.questions.filter { $0.category == category }.count
            guard n > 0, let chip = qc.categories[category.rawValue]?.chip else { return nil }
            return "\(n) \(chip.lowercased())"
        }
        return "\(set.questions.count) questions: " + parts.joined(separator: " · ")
    }

    private func content(_ set: QuestionSet) -> some View {
        let hospital = app.feed.hospital(set.info.hospitalId)?.shortName ?? ""
        let total = set.questions.count
        return ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text(set.info.title).textStyle(.bodyStrong)
                        Spacer(minLength: 6)
                        if set.info.isSample { SampleTag() }
                    }
                    PracticeLabel(detail: c("openWithPass", ["date": DateText.monthDayYear(set.info.generatedOn), "total": total]))
                    Text(summary(set)).textStyle(.smallStrong)
                    ForEach(Array(set.questions.enumerated()), id: \.element.id) { index, question in
                        QuestionRow(question: question, isSample: set.info.isSample,
                                    position: c("of", ["i": index + 1, "n": total]), showsExercise: true)
                            .id(index)
                        RowDivider()
                    }
                    Text(c("setSources", ["sources": set.info.sources.map(\.title).joined(separator: ", ")])).textStyle(.small)
                    Text(Contract.bold(qc.howMadeLead) + AttributedString(" " + Contract.fill(qc.howMadeShort, ["hospital": hospital])))
                        .textStyle(.small).foregroundStyle(Theme.muted)
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            PrimaryButton(title: c("start", ["total": total])) { withAnimation { proxy.scrollTo(0, anchor: .top) } }
                .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
    }
}
