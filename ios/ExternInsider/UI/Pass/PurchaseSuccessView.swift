import SwiftUI

/// Frame: purchase-success. The pass is on. Adding an email is offered once and is optional.
struct PurchaseSuccessView: View {
    @Environment(AppModel.self) private var app
    private let c = Copy.block("pass")

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                PassActiveBody(
                    title: Contract.shared.pass.activeTitleApp, note: c["successNote"], keep: c["successKeep"],
                    showsWebCard: true, receipt: true
                )
            }
            .padding(.horizontal, Theme.pad)
            .padding(.top, 16)
            .padding(.bottom, 24)
        }
        .screen("purchase-success")
    }
}
