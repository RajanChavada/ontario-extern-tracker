import SwiftUI

/// Frame: saved-tracker. Saved postings with their tracker stage. Saving and "Applied" are free.
struct SavedTrackerView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        StubScreen(frameID: "saved-tracker", facts: app.saved.savedIDs.map { id in
            "\(app.feed.posting(id)?.title ?? id): \(app.saved.stage(id)?.rawValue ?? "")"
        })
    }
}
