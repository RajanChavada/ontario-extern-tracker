import SwiftUI

/// The label every questions screen carries: these are practice questions, and they are not the hospital's own.
/// The sentence comes from the contract. `detail` is the line under it, such as the date and the counts.
struct PracticeLabel: View {
    var detail: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(Contract.shared.questions.label)
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(Theme.navy)
            if let detail {
                Text(detail).textStyle(.tiny).foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(CardBackground(fill: Theme.tint, radius: Theme.radius.input, shadow: nil))
        .accessibilityElement(children: .combine)
    }
}
