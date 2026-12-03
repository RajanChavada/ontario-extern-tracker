import SwiftUI

/// The SAMPLE mark that sits on every sample posting and every sample question.
struct SampleTag: View {
    var text: String = Contract.shared.questions.sampleTag

    var body: some View {
        Text(text)
            .textStyle(.sampleTag)
            .tracking(0.7)
            .foregroundStyle(Theme.muted)
            .padding(.horizontal, 4)
            .frame(minHeight: 14)
            .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(Theme.muted, style: StrokeStyle(lineWidth: 1, dash: [2, 2])))
            .fixedSize()
    }
}
