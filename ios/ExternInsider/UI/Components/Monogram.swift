import SwiftUI

/// The hospital's initials in a 40 pt tile. A sample posting carries SAMPLE under the tile.
struct Monogram: View {
    let initials: String
    var isSample = false

    var body: some View {
        VStack(spacing: 4) {
            Text(initials)
                .textStyle(.monogram)
                .foregroundStyle(Theme.navy)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: Theme.radius.mono).fill(Theme.paper))
                .overlay(RoundedRectangle(cornerRadius: Theme.radius.mono).strokeBorder(Theme.navy, lineWidth: Theme.border))
            if isSample {
                Text(Contract.shared.questions.sampleTag)
                    .font(.system(size: 8, weight: .heavy))
                    .tracking(0.5)
                    .foregroundStyle(Theme.muted)
                    .fixedSize()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(isSample ? Contract.shared.questions.sampleTag : "")
    }
}
