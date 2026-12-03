import SwiftUI

/// Frame: notification-priming. Shown once, after the first save. iOS asks only after the student taps the yellow button.
struct NotificationPrimingView: View {
    @Environment(AppModel.self) private var app
    let savedPostingID: String?
    @State private var email = ""
    @State private var signingUp = false

    private let c = Copy.block("priming")

    private var savedTitle: String? {
        savedPostingID.flatMap { app.feed.posting($0)?.title }.map { c("savedTitle", ["title": $0]) }
    }

    var body: some View {
        let open = app.feed.postings.filter { app.displayState($0)?.status == .open }
        let pools = open.filter { $0.type == .talentPool }.count
        return VStack(spacing: 0) {
            TopBar(title: savedTitle, onBack: { app.router.pop() })
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    preview(open: open.count - pools, pools: pools)
                    Text(c["title"]).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
                    Text(c("body", ["n": app.feed.hospitals.count])).textStyle(.body)
                    ForEach([c["b1"], c["b2"]], id: \.self) { line in
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Icon.check.image(size: 14, weight: .bold)
                            Text(line).textStyle(.body)
                        }
                    }
                    emailBlock
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 4) {
                PrimaryButton(title: c["turnOn"], leading: .bell) {
                    Task { await app.requestPush(); app.router.pop() }
                }
                Text(c["next"]).textStyle(.tiny).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                TextLink(title: c["notNow"]) { app.router.pop() }
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
        .screen("notification-priming")
    }

    private func preview(open: Int, pools: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(c["previewApp"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                Spacer()
                Text(c["previewTime"]).textStyle(.tiny).foregroundStyle(Theme.muted)
            }
            Text(c("previewTitle", ["n": open, "m": pools])).textStyle(.smallStrong)
            Text(c["previewBody"]).textStyle(.small)
        }
        .padding(12)
        .card(tinted: true)
        .accessibilityElement(children: .combine)
    }

    private var emailBlock: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(c["orEmail"]).textStyle(.smallStrong)
            HStack(spacing: 8) {
                EmailField(email: $email)
                Button(Contract.shared.email.buttons.app) { signUp() }
                    .buttonStyle(SecondaryButtonStyle(small: true))
                    .disabled(signingUp || !EmailField.looksValid(email))
            }
            SenderLine(privacyTitle: HomeCopy.shared.privacyPolicy)
        }
    }

    /// Pressing the button is the consent. Nothing is ticked for the student.
    private func signUp() {
        let address = email.trimmingCharacters(in: .whitespaces)
        signingUp = true
        Task {
            defer { signingUp = false }
            guard (try? await app.account.signup(email: address, surface: .priming)) != nil else { return }
            app.router.push(.emailConfirm(email: address))
        }
    }
}
