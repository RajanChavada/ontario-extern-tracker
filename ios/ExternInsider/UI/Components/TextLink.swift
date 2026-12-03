import SwiftUI

/// An underlined text link that acts as a button, with a 44 pt tap target.
struct TextLink: View {
    let title: String
    var style: TextStyle = .link
    /// Where a short title sits inside its 44 pt target. `.trailing` puts it flush right, as the markup's Skip.
    var alignment: Alignment = .center
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .textStyle(style)
                .underline()
                .foregroundStyle(Theme.ink)
                .frame(minWidth: Theme.minTap, minHeight: Theme.minTap, alignment: alignment)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
