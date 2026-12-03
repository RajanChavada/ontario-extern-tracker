import SwiftUI

/// Frame: purchase-success. The pass is on. Adding an email is offered once, is optional, and only shows once web accounts are open.
struct PurchaseSuccessView: View {
    @Environment(AppModel.self) private var app
    private let c = Copy.block("pass")

    var body: some View {
        PassPage {
            IconButton(icon: .close, label: "Close") { app.router.open([], in: .openings) }
            Spacer(minLength: 8)
            Badge(text: c["passActive"], kind: .pass)
        } content: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) {
                    Image(.logo).resizable().scaledToFit().frame(width: 52, height: 52).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(Contract.shared.pass.activeTitleApp).tracking(-0.24)
                            .passText(size: 24, weight: .bold, design: .rounded, lineHeight: 1.15, relativeTo: .title)
                            .accessibilityAddTraits(.isHeader)
                        Text(c["successNote"]).textStyle(.small)
                    }
                }
                Text(c["successKeep"]).textStyle(.small).foregroundStyle(Theme.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 14 + Theme.border)
            .padding(.horizontal, 16 + Theme.border)
            .card(tinted: true)
            .padding(.top, 8)

            FieldLabel(text: c["nowOpen"])
            PassBenefits()

            if app.account.isAvailable { webCard }
        } footer: {
            PassActiveActions(receipt: true)
        }
        .screen("purchase-success")
    }

    /// Adding an email, offered once web accounts are open.
    private var webCard: some View {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(c["webTitle"]).passText(size: 14.5, weight: .bold, lineHeight: 21 / 14.5)
                    // A small line inside 15 pt text keeps the 21 pt line box of its parent.
                    Text(c["webBody"]).textStyle(.small, lineHeight: 21 / 12.5).foregroundStyle(Theme.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                SecondaryButton(title: c["addEmail"], small: true) { app.router.push(.addEmail) }
                    .fixedSize()
            }
            .padding(.vertical, 10 + Theme.border)
            .padding(.horizontal, 12 + Theme.border)
            .box()
            .padding(.top, 12)
    }
}
