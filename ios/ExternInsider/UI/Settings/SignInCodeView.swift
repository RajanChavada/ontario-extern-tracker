import SwiftUI

/// Frame: sign-in-code. Sign in with an emailed code to bring a web purchase into the app.
struct SignInCodeView: View {
    @Environment(AppModel.self) private var app
    let email: String?

    var body: some View {
        StubScreen(frameID: "sign-in-code", facts: [
            email ?? "no email yet",
            "Code length: \(Contract.shared.auth.codeLength)",
            "Sign-in available: \(app.account.isAvailable)",
        ])
    }
}
