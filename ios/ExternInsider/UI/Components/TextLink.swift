import SwiftUI

/// An underlined text link that acts as a button, with a 44 pt tap target.
struct TextLink: View {
    let title: String
    var style: TextStyle = .link
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .textStyle(style)
                .underline()
                .foregroundStyle(Theme.ink)
                .frame(minWidth: Theme.minTap, minHeight: Theme.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
