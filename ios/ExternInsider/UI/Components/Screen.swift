import SwiftUI

extension View {
    /// Marks the root of a screen: paper background, navy text, no system navigation bar, and the
    /// accessibility identifier "screen-<frame id>" that UI tests and screenshot scripts wait for.
    func screen(_ frameID: String) -> some View {
        frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .background(Theme.paper.ignoresSafeArea())
            .foregroundStyle(Theme.navy)
            .toolbar(.hidden, for: .navigationBar)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("screen-" + frameID)
    }
}

/// A placeholder for a screen that is not built yet. It shows its frame id and what it was opened with,
/// so the route, the state and the services behind it can be checked before the real layout exists.
struct StubScreen: View {
    @Environment(AppModel.self) private var app
    let frameID: String
    var facts: [String] = []

    var body: some View {
        VStack(spacing: 0) {
            if !app.router.isAtRoot {
                TopBar(onBack: { app.router.pop() })
            }
            VStack(alignment: .leading, spacing: 8) {
                Text("screen-" + frameID).textStyle(.screenTitle)
                Text("This screen is not built yet.").textStyle(.body).foregroundStyle(Theme.muted)
                ForEach(facts, id: \.self) { Text($0).textStyle(.small) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, Theme.pad)
            .padding(.top, 12)
            Spacer(minLength: 0)
        }
        .screen(frameID)
    }
}
