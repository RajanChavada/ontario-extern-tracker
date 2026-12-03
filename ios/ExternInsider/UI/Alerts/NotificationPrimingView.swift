import SwiftUI

/// Frame: notification-priming. Shown once, after the first save, never on first launch.
/// iOS asks for permission only after the student says yes here (`app.requestPush()`).
struct NotificationPrimingView: View {
    @Environment(AppModel.self) private var app
    let savedPostingID: String?

    var body: some View {
        StubScreen(frameID: "notification-priming", facts: [
            "Saved posting: \(savedPostingID.flatMap { app.feed.posting($0)?.title } ?? "none")",
        ])
    }
}
