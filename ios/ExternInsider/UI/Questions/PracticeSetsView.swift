import SwiftUI

/// Frame: practice-sets. The general sets (practice for every posting) and the interview guide.
/// Without the pass a set opens on its free sample and the guide row opens the pass screen.
struct PracticeSetsView: View {
    @Environment(AppModel.self) private var app

    private let c = Copy.block("questions")
    private var qc: Contract.Questions { Contract.shared.questions }

    var body: some View {
        VStack(spacing: 0) {
            TopBar(title: c["generalTitle"], onBack: { app.router.pop() })
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(qc.label).fontWeight(.bold).textStyle(.chip)
                        Text(c["generalIntro"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 12 + Theme.border)
                    .padding(.vertical, 7 + Theme.border)
                    .background(CardBackground(fill: Theme.tint, radius: Theme.radius.input, shadow: nil))
                    .padding(.top, 6)

                    FrameKit.Lab(text: c["generalHeader"])
                    FrameKit.SetGroup {
                        ForEach(Array(app.generalSets.enumerated()), id: \.element.id) { index, set in
                            setRow(set, divider: index < app.generalSets.count - 1)
                        }
                    }

                    FrameKit.Lab(text: Copy.block("guide")["title"])
                    FrameKit.SetGroup { guideRow }

                    Text(qc.noAnswerKey)
                        .textStyle(.tiny).foregroundStyle(Theme.muted)
                        .padding(.top, 10)
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
        }
        .screen("practice-sets")
    }

    /// With the pass a row opens the whole set; without it, the free sample and the locked counts.
    private func setRow(_ set: PublicSet, divider: Bool) -> some View {
        Button {
            app.router.push(app.hasPass ? .practiceSet(setID: set.id) : .questions(.set(id: set.id), startAtLocked: false))
        } label: {
            FrameKit.SetRow(title: set.info.title,
                            detail: app.hasPass ? c("openWithPassGeneral", ["total": set.total]) : c("generalLine", ["total": set.total, "free": set.shownFree.count]),
                            divider: divider) {
                FrameKit.Go(title: c["open"])
            }
        }
        .buttonStyle(.plain)
    }

    private var guideRow: some View {
        Button { app.router.push(app.hasPass ? .guide : .pass(from: .lockedRow)) } label: {
            FrameKit.SetRow(title: Copy.block("account")["guideRow"], detail: app.hasPass ? nil : Copy.block("guide")["locked"], divider: false) {
                if !app.hasPass { LockTile() }
            } trailing: {
                if app.hasPass { FrameKit.Go(title: Copy.block("account")["read"]) } else { Badge(text: PassBadge.text, kind: .pass) }
            }
        }
        .buttonStyle(.plain)
    }
}
