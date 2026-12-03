import SwiftUI

/// The bar at the top of a pushed screen: a round back button, an optional centred title, and trailing buttons.
/// Screens hide the system navigation bar and use this one.
struct TopBar<Trailing: View>: View {
    var title: String?
    var onBack: (() -> Void)?
    @ViewBuilder var trailing: Trailing

    var body: some View {
        ZStack {
            if let title {
                Text(title).textStyle(.navTitle).foregroundStyle(Theme.navy).accessibilityAddTraits(.isHeader)
            }
            HStack(spacing: 6) {
                if let onBack {
                    IconButton(icon: .back, label: "Back", action: onBack)
                }
                Spacer(minLength: 0)
                trailing
            }
        }
        .frame(minHeight: 48)
        .padding(.horizontal, Theme.pad)
    }
}

extension TopBar where Trailing == EmptyView {
    init(title: String? = nil, onBack: (() -> Void)? = nil) {
        self.init(title: title, onBack: onBack) { EmptyView() }
    }
}

/// The large title at the top of a tab's first screen: "Alerts", "Saved", "Settings".
struct ScreenTitle: View {
    let text: String

    var body: some View {
        Text(text)
            .textStyle(.screenTitle)
            .foregroundStyle(Theme.navy)
            .frame(maxWidth: .infinity, minHeight: Theme.minTap, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}
