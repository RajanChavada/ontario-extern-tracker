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
                VStack(alignment: .leading, spacing: 0) {
                    FrameKit.markedTitle(c["addEmailTitle"], marked: "on the web too.")
                        .padding(.top, 12)
                        .padding(.bottom, 8)
                    Text(c["addEmailBody"]).textStyle(.lead).foregroundStyle(Theme.muted)
                        .padding(.bottom, 12)
                    FrameKit.Lab(text: c["yourEmail"], top: 0)
                    EmailField(email: $email)
                    Text(c["codeNote"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                        .padding(.top, 6)
                        .padding(.bottom, 12)

                    Button { roundup.toggle() } label: {
                        HStack(alignment: .top, spacing: 10) {
                            Icon.check.image(size: 14, weight: .bold)
                                .opacity(roundup ? 1 : 0)
                                .frame(width: 22, height: 22)
                                .background(RoundedRectangle(cornerRadius: 6).fill(roundup ? Theme.yellow : Theme.white))
                                .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Theme.navy, lineWidth: Theme.border))
                            Text(consent).fontWeight(.regular).textStyle(.chip).multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(roundup ? .isSelected : [])

                    FrameKit.notice(Text(oneApple)).padding(.top, 12)
                    if failed { Text(c["couldNotSend"]).textStyle(.smallStrong).padding(.top, 8) }
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 0) {
                // Full colour like the frame; it stays disabled until the address looks valid.
                PrimaryButton(title: c["sendCode"]) { send() }
                    .disabled(sending || !EmailField.looksValid(email))
                TextLink(title: c["notNow"]) { app.router.pop() }
            }
            .padding(.horizontal, Theme.pad)
        }
        .screen("add-email")
    }

    /// The roundup sentence with its sender, as one line beside the box.
    private var consent: String {
        let email = Contract.shared.email
        return "\(email.roundupCheckbox) \(email.roundupCheckboxSenderLead) \(Contract.shared.senderLine)"
    }

    /// "One Apple purchase links to one email." in bold, then the refund rule.
    private var oneApple: AttributedString {
        let text = c["oneApple"]
        guard let end = text.range(of: ". ") else { return AttributedString(text) }
        return Contract.bold(String(text[..<end.lowerBound]) + ".") + AttributedString(" " + text[end.upperBound...])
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
