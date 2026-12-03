import SwiftUI

/// Frames: alerts-settings, alerts-settings-off, alerts-settings-denied.
/// One view. iOS permission and the student's own push switch pick the state.
struct AlertsSettingsView: View {
    @Environment(AppModel.self) private var app

    var frameID: String {
        switch app.pushStatus {
        case .denied: "alerts-settings-denied"
        case .allowed: app.saved.pushWanted ? "alerts-settings" : "alerts-settings-off"
        case .undetermined: "alerts-settings-off"
        }
    }

    var body: some View {
        StubScreen(frameID: frameID, facts: ["Push switch: \(app.saved.pushWanted)"])
            .task { await app.refreshPushStatus() }
    }
}
