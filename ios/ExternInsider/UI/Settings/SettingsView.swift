import SwiftUI

/// Frame: settings. The first screen of the More tab.
struct SettingsView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        StubScreen(frameID: "settings", facts: [
            "Pass active: \(app.hasPass)",
            "Signed in as: \(app.accountEmail ?? "nobody")",
        ])
    }
}
