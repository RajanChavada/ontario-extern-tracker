import SwiftUI

/// Frames: posting-detail, posting-detail-talent-pool, posting-detail-closed.
/// One view. The posting's type and what it is today pick the state.
struct PostingDetailView: View {
    @Environment(AppModel.self) private var app
    let postingID: String

    private var posting: Posting? { app.feed.posting(postingID) }

    /// A posting that is missing from the feed reads as closed.
    var frameID: String {
        guard let posting, let state = app.displayState(posting), state.status != .closed else {
            return "posting-detail-closed"
        }
        return posting.type == .talentPool ? "posting-detail-talent-pool" : "posting-detail"
    }

    var body: some View {
        StubScreen(frameID: frameID, facts: [
            posting?.title ?? postingID,
            "Saved: \(app.saved.isSaved(postingID))",
            "Question set: \(app.publicSet(for: .posting(id: postingID))?.id ?? "none")",
        ])
    }
}
