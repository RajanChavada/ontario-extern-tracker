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
            TopBar(onBack: { app.router.pop() }) {
                if let savedTitle { Text(savedTitle).textStyle(.small).foregroundStyle(Theme.muted).lineLimit(1) }
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    preview(open: open.count - pools, pools: pools)
                    Text(c["title"]).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
                    Text(c("body", ["n": app.feed.hospitals.count])).textStyle(.body).foregroundStyle(Theme.muted)
                    ForEach([c["b1"], c["b2"]], id: \.self) { line in
                        HStack(spacing: 12) {
                            Icon.check.image(size: 13, weight: .bold)
                                .frame(width: 28, height: 28)
                                .background(Circle().fill(Theme.yellow))
                                .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
                            Text(line).textStyle(.body)
                        }
                    }
                    PrimaryButton(title: c["turnOn"], leading: .bell) {
                        Task { await app.requestPush(); app.router.pop() }
                    }
                    .padding(.top, 14)
                    Text(c["next"]).textStyle(.tiny).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                    emailBlock
                    TextLink(title: c["notNow"]) { app.router.pop() }.frame(maxWidth: .infinity)
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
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
            Text(c(open == 1 ? "onePosting" : "manyPostings", ["n": open]) + ", " + c(pools == 1 ? "onePool" : "manyPools", ["m": pools]))
                .textStyle(.smallStrong)
            Text(c["previewBody"]).textStyle(.small)
        }
        .padding(12)
        .card()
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
        .padding(12)
        .card()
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
