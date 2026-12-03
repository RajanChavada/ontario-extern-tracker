import SwiftUI

/// A list section's title with a short note on the right. `highlighted` puts the yellow marker behind the title.
struct SectionHeader: View {
    let title: String
    var note: String?
    var highlighted = false

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .textStyle(.sectionTitle)
                .foregroundStyle(Theme.navy)
                .padding(.horizontal, highlighted ? 2 : 0)
                .background {
                    if highlighted {
                        RoundedRectangle(cornerRadius: 3).fill(Theme.yellow).padding(.vertical, 1)
                    }
                }
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if let note {
                Text(note).textStyle(.small).foregroundStyle(Theme.muted)
            }
        }
        .padding(.vertical, 5)
    }
}

/// The small upper-case label above a group of rows or a field.
struct FieldLabel: View {
    let text: String

    var body: some View {
        Text(text.uppercased())
            .textStyle(.label)
            .tracking(0.7)
            .foregroundStyle(Theme.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 2)
            .padding(.top, 10)
            .padding(.bottom, 5)
            .accessibilityAddTraits(.isHeader)
    }
}
