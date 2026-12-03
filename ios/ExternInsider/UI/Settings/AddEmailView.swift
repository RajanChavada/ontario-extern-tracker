import SwiftUI

/// Frame: add-email. Optional: link an app purchase to an email so the pass also opens on the website.
struct AddEmailView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        StubScreen(frameID: "add-email", facts: [
            "Purchase record ready: \(app.pass.signedTransaction != nil)",
            "Signed in as: \(app.accountEmail ?? "nobody")",
        ])
    }
}
