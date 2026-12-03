import SwiftUI

/// Frame: email-confirm. "Check your inbox to confirm."
struct EmailConfirmView: View {
    let email: String

    var body: some View {
        StubScreen(frameID: "email-confirm", facts: [email])
    }
}
