import SwiftUI

/// The email box used by every email form. The placeholder comes from the contract.
struct EmailField: View {
    @Binding var email: String
    @FocusState private var focused: Bool

    var body: some View {
        // The frames draw the placeholder in the muted navy, not the system grey.
        TextField("", text: $email, prompt: Text(Contract.shared.email.placeholder).foregroundStyle(Theme.muted))
            .focused($focused)
            .textStyle(.body)
            .foregroundStyle(Theme.navy)
            .keyboardType(.emailAddress)
            .textContentType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .padding(.horizontal, 12 + Theme.border)
            .frame(minHeight: 46)
            .background(RoundedRectangle(cornerRadius: Theme.radius.input).fill(Theme.white))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius.input).strokeBorder(Theme.navy, lineWidth: Theme.border))
            // iOS keeps the text field one line high. A tap anywhere in the 46 pt box focuses it.
            .contentShape(Rectangle())
            .onTapGesture { focused = true }
    }

    /// A light check before sending: something, an at sign, something with a dot. The server decides the rest.
    static func looksValid(_ email: String) -> Bool {
        let parts = email.trimmingCharacters(in: .whitespaces).split(separator: "@", omittingEmptySubsequences: false)
        return parts.count == 2 && !parts[0].isEmpty && parts[1].contains(".") && !parts[1].hasPrefix(".") && !parts[1].hasSuffix(".")
    }
}

/// The line that sits under every email form: what will be sent, who sends it, the postal address and the contact.
/// All of it comes from the contract. The privacy link shows only when this build has a site address.
struct SenderLine: View {
    /// False where the consent sentence is already shown beside a checkbox.
    var showsConsent = true
    var privacyTitle: String?

    private var text: AttributedString {
        let contract = Contract.shared
        var out = AttributedString((showsConsent ? contract.email.consentText + " " : "") + contract.senderLine)
        if let privacyTitle, let url = AppConfig.current.siteURL?.appendingPathComponent("privacy") {
            var link = AttributedString(privacyTitle)
            link.link = url
            link.foregroundColor = Theme.ink
            link.underlineStyle = .single
            out += AttributedString(" · ") + link
        }
        return out
    }

    var body: some View {
        Text(text)
            .textStyle(.tiny)
            .foregroundStyle(Theme.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
