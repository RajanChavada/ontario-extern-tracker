import SwiftUI

/// The white notice box: a stale banner, a rule the student should know, a status message.
struct Notice<Content: View>: View {
    /// Space between the border and the text. A screen can pass the CSS padding plus `Theme.border`.
    var padding = EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12)
    @ViewBuilder let content: Content

    var body: some View {
        content
            .textStyle(.small)
            .foregroundStyle(Theme.navy)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(padding)
            .background(CardBackground(radius: Theme.radius.notice, shadow: nil))
            .accessibilityElement(children: .combine)
    }
}
