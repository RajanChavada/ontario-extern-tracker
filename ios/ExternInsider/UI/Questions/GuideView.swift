import SwiftUI

/// Frame: guide. The interview guide, bundled with the app and open with the pass.
struct GuideView: View {
    @Environment(AppModel.self) private var app

    private let c = Copy.block("guide")

    var body: some View {
        VStack(spacing: 0) {
            TopBar(title: c["title"], onBack: { app.router.pop() })
            if let guide = app.guide { content(guide) } else { locked }
        }
        .screen("guide")
    }

    private func content(_ guide: InterviewGuide) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                FrameKit.markedTitle(guide.title, marked: "guide")
                    .padding(.top, 6)
                ForEach(guide.sections) { section in
                    Text(section.heading).textStyle(.bodyStrong).accessibilityAddTraits(.isHeader)
                        .padding(.top, 18)
                        .padding(.bottom, 4)
                    ForEach(Array(section.blocks.enumerated()), id: \.offset) { _, block in
                        blockView(block).padding(.top, 6)
                    }
                }
            }
            .foregroundStyle(Theme.navy)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 24)
        }
    }

    @ViewBuilder
    private func blockView(_ block: InterviewGuide.Block) -> some View {
        switch block {
        case .text(let text):
            Text(text).textStyle(.body)
        case .list(let items):
            VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("•").textStyle(.body)
                        Text(item).textStyle(.body)
                    }
                }
            }
        }
    }

    private var locked: some View {
        VStack(spacing: 12) {
            LockTile()
            Text(c["locked"]).textStyle(.body).multilineTextAlignment(.center)
            PrimaryButton(title: Copy.block("questions")["seePass"]) { app.router.push(.pass(from: .lockedRow)) }
        }
        .padding(Theme.pad)
        .frame(maxHeight: .infinity)
    }
}
