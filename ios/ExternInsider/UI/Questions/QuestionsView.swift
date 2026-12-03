import SwiftUI

/// Frames: questions-free-sample, questions-locked, questions-not-generated.
/// One view. Free sample and locked are the same screen (locked is scrolled down to the locked rows).
/// Not generated is the state when there is no set for this posting or hospital.
struct QuestionsView: View {
    @Environment(AppModel.self) private var app
    let target: QuestionsTarget
    let startAtLocked: Bool

    private var set: PublicSet? { app.publicSet(for: target) }

    var frameID: String {
        guard set != nil else { return "questions-not-generated" }
        return startAtLocked ? "questions-locked" : "questions-free-sample"
    }

    var body: some View {
        StubScreen(frameID: frameID, facts: set.map { set in
            ["\(set.info.title): \(set.total) questions, \(set.shownFree.count) free, \(set.lockedCount) locked"]
        } ?? [])
    }
}
