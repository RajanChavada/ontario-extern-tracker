import SwiftUI

/// Frame: onboarding. The alternative first screen that explains the tracker before the feed.
struct OnboardingView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        StubScreen(frameID: "onboarding", facts: ["Hospitals in the feed: \(app.feed.hospitals.count)"])
    }
}
