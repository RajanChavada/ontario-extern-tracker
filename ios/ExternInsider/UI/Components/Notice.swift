import SwiftUI

/// The white notice box: a stale banner, a rule the student should know, a status message.
struct Notice<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        content
            .textStyle(.small)
            .foregroundStyle(Theme.navy)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(CardBackground(radius: Theme.radius.notice, shadow: nil))
            .accessibilityElement(children: .combine)
    }
}
