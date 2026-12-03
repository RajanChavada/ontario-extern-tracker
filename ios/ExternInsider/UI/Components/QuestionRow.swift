import SwiftUI

/// One open question: its type, the question, where it came from, and (when `showsExercise`) how to practise it.
/// Used for free sample rows and for every row of a set opened with the pass.
struct QuestionRow: View {
    let question: Question
    var isSample = false
    /// "1 of 12", shown beside the type.
    var position: String?
    var showsExercise = false

    private var copy: Contract.Questions { Contract.shared.questions }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                Text((copy.categories[question.category.rawValue]?.type ?? "").uppercased())
                    .textStyle(.questionType)
                    .tracking(0.5)
                Spacer(minLength: 6)
                if let position { Text(position).textStyle(.tiny).foregroundStyle(Theme.muted) }
                if isSample { SampleTag() }
            }
            Text(question.prompt).textStyle(.question)
            if showsExercise, let exercise = copy.formats[question.format.rawValue]?.exercise {
                Text(exercise).textStyle(.small)
            }
            Text("\(copy.sourcedFromLead) \(question.from.note)")
                .textStyle(.tiny)
                .foregroundStyle(Theme.muted)
        }
        .foregroundStyle(Theme.navy)
        .frame(maxWidth: .infinity, alignment: .leading)
        .multilineTextAlignment(.leading)
        .padding(.vertical, 7)
        .accessibilityElement(children: .combine)
    }
}
