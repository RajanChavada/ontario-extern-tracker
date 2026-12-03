import SwiftUI

/// Frame: purchase-success. "Your pass is active."
struct PurchaseSuccessView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        StubScreen(frameID: "purchase-success", facts: ["Pass active: \(app.hasPass)"])
    }
}
