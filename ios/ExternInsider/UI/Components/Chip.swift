import SwiftUI

/// A filter chip. Navy when selected.
struct Chip: View {
    let title: String
    let isOn: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .textStyle(.chip)
                .foregroundStyle(isOn ? Theme.white : Theme.navy)
                .padding(.horizontal, 12)
                .frame(minHeight: 36)
                .background(Capsule().fill(isOn ? Theme.navy : Theme.white))
                .overlay(Capsule().strokeBorder(Theme.navy, lineWidth: Theme.border))
                .padding(.vertical, 4)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}
