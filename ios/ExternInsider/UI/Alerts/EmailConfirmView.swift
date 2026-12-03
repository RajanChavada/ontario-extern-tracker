import SwiftUI

/// Frame: email-confirm. The student is on the list only after tapping the link we emailed.
struct EmailConfirmView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let email: String

    private let c = Copy.block("emailConfirm")

    private var title: AttributedString {
        var title = AttributedString(Contract.shared.email.sentTitleApp)
        if let range = title.range(of: "to confirm.") { title[range].backgroundColor = Theme.yellow }
        return title
    }

    /// The sent line with the address in bold navy, as in the frame.
    private var sentBody: AttributedString {
        let template = Contract.shared.email.sentBody
        let parts = template.components(separatedBy: "{email}")
        guard parts.count == 2 else { return AttributedString(Contract.fill(template, ["email": email])) }
        var address = Contract.bold(email)
        address.foregroundColor = Theme.navy
        return AttributedString(parts[0]) + address + AttributedString(parts[1])
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 0) {
                    HStack {
                        IconButton(icon: .close, label: "Close") { app.router.popToRoot() }
                        Spacer(minLength: 0)
                    }
                    .frame(height: Theme.minTap)
                    Image("Logo").resizable().scaledToFit().frame(width: 96, height: 96).accessibilityHidden(true)
                        .padding(.top, 30)
                    Text(title).textStyle(.heroTitle, lineHeight: 1.15).accessibilityAddTraits(.isHeader)
                        .padding(.top, 12)
                    Text(sentBody).textStyle(.body).foregroundStyle(Theme.muted)
                        .padding(.top, 8)
                    signedUpFor
                        .padding(.top, 22)
                }
                .multilineTextAlignment(.center)
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 0) {
                PrimaryButton(title: c["openMail"]) {
                    if let url = URL(string: "message://") { openURL(url) }
                }
                TextLink(title: c["different"]) { app.router.pop() }
                    .padding(.top, 4)
                SenderLine(showsConsent: false).multilineTextAlignment(.center)
            }
            .padding(.horizontal, Theme.pad)
        }
        .screen("email-confirm")
    }

    private var signedUpFor: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(c["whatHeader"]).textStyle(.label).tracking(0.69).foregroundStyle(Theme.muted)
            VStack(alignment: .leading, spacing: 9) {
                ForEach(Contract.shared.email.signedUpFor, id: \.self) { TickLine(text: $0) }
            }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 12 + Theme.border)
        .padding(.bottom, 9 + 4 + Theme.border)
        .padding(.horizontal, 14 + Theme.border)
        .box()
    }
}
