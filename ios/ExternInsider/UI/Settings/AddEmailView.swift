import SwiftUI

/// Frame: add-email. Optional, after a purchase: an email lets the pass open on the web too.
/// The weekly roundup box starts unticked. Adding an email does not sign anyone up for email.
struct AddEmailView: View {
    @Environment(AppModel.self) private var app
    @State private var email = ""
    @State private var roundup = false
    @State private var sending = false
    @State private var failed = false

    private let c = Copy.block("account")

    var body: some View {
        VStack(spacing: 0) {
            TopBar(title: Copy.block("pass")["addEmail"], onBack: { app.router.pop() })
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(c["addEmailTitle"]).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
                    Text(c["addEmailBody"]).textStyle(.body)
                    FieldLabel(text: c["yourEmail"])
                    EmailField(email: $email)
                    Text(c["codeNote"]).textStyle(.small).foregroundStyle(Theme.muted)

                    Button { roundup.toggle() } label: {
                        HStack(alignment: .top, spacing: 10) {
                            Icon.check.image(size: 14, weight: .bold)
                                .opacity(roundup ? 1 : 0)
                                .frame(width: 26, height: 26)
                                .background(RoundedRectangle(cornerRadius: 6).fill(roundup ? Theme.yellow : Theme.white))
                                .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Theme.navy, lineWidth: Theme.border))
                                .frame(minWidth: Theme.minTap, minHeight: Theme.minTap)
                            Text(Contract.shared.email.roundupCheckbox).textStyle(.small).multilineTextAlignment(.leading)
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(roundup ? .isSelected : [])
                    SenderLine(showsConsent: false)

                    Text(c["oneApple"]).textStyle(.small).foregroundStyle(Theme.muted)
                    if failed { Text(c["couldNotSend"]).textStyle(.smallStrong) }
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 4) {
                PrimaryButton(title: c["sendCode"]) { send() }
                    .disabled(sending || !EmailField.looksValid(email))
                    .opacity(EmailField.looksValid(email) ? 1 : 0.5)
                TextLink(title: c["notNow"]) { app.router.pop() }
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
        .screen("add-email")
    }

    private func send() {
        let address = email.trimmingCharacters(in: .whitespaces)
        sending = true
        failed = false
        Task {
            defer { sending = false }
            do {
                try await app.account.requestCode(email: address)
                if roundup { try? await app.account.signup(email: address, surface: .addEmailCheckbox) }
                app.router.push(.signInCode(email: address))
            } catch {
                failed = true
            }
        }
    }
}
