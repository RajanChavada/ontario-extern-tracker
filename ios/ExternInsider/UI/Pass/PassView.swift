import SwiftUI

/// Frames: paywall, paywall-loading, paywall-unavailable, paywall-pending, paywall-restore-none,
/// paywall-restore-success. One view, driven by `app.passState` and the last restore.
/// Rules this screen holds: it is pushed, never a sheet and never the first screen. The price is only ever
/// the store's `displayPrice`, and Buy stays hidden until it loads. Nothing here leads to a web payment.
struct PassView: View {
    @Environment(AppModel.self) private var app
    let entry: PassEntry

    var frameID: String {
        switch app.passState {
        case .loading, .unknown: "paywall-loading"
        case .unavailable: "paywall-unavailable"
        case .pending: "paywall-pending"
        case .active: "paywall-restore-success"
        case .notPurchased, .refunded: app.lastRestore == RestoreOutcome.none ? "paywall-restore-none" : "paywall"
        }
    }

    var body: some View {
        StubScreen(frameID: frameID, facts: [
            "Opened from: \(entry.rawValue)",
            "Price loaded: \(app.pass.displayPrice != nil)",
        ])
        .task { app.analytics.track(.passViewed, from: entry) }
    }
}
