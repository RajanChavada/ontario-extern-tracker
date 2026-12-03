import SwiftUI

/// Frame: practice-set. The full set, open with the pass.
struct PracticeSetView: View {
    @Environment(AppModel.self) private var app
    let setID: String

    var body: some View {
        StubScreen(frameID: "practice-set", facts: [
            "Pass active: \(app.hasPass)",
            "Questions loaded: \(app.fullSet(setID)?.questions.count ?? 0)",
        ])
        .task { await app.loadFullSets() }
    }
}
