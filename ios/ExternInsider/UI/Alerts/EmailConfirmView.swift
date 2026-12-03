import SwiftUI

/// Frame: email-confirm. The student is on the list only after tapping the link we emailed.
struct EmailConfirmView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let email: String

    private let c = Copy.block("emailConfirm")

    var body: some View {
        VStack(spacing: 0) {
            TopBar(onBack: { app.router.pop() })
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(Contract.shared.email.sentTitleApp).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
                    Text(Contract.fill(Contract.shared.email.sentBody, ["email": email])).textStyle(.body)
                    VStack(alignment: .leading, spacing: 8) {
                        Text(c["whatHeader"]).textStyle(.label).foregroundStyle(Theme.muted)
                        ForEach(Contract.shared.email.signedUpFor, id: \.self) { line in
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Icon.check.image(size: 14, weight: .bold)
                                Text(line).textStyle(.body)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .box()
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 4) {
                PrimaryButton(title: c["openMail"], leading: .mail) {
                    if let url = URL(string: "message://") { openURL(url) }
                }
                SecondaryButton(title: c["different"]) { app.router.pop() }
                SenderLine(showsConsent: false).padding(.top, 4)
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
        .screen("email-confirm")
    }
}
