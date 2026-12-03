import SwiftUI

/// The yellow lock tile used wherever something is part of the pass.
struct LockTile: View {
    var body: some View {
        Icon.lock.image(size: 14, weight: .bold)
            .foregroundStyle(Theme.navy)
            .frame(width: 26, height: 26)
            .background(RoundedRectangle(cornerRadius: Theme.radius.lock).fill(Theme.yellow))
            .overlay(RoundedRectangle(cornerRadius: Theme.radius.lock).strokeBorder(Theme.navy, lineWidth: Theme.border))
    }
}

/// A locked group of questions: a category and a count only. Never hidden or blurred text.
/// Tapping it opens the pass screen.
struct LockedRow: View {
    let summary: LockedSummary
    let action: () -> Void

    private var copy: Contract.Questions.CategoryCopy? {
        Contract.shared.questions.categories[summary.category.rawValue]
    }

    /// "4 more questions", "1 more exercise".
    private var countText: String {
        let unit = copy.map { summary.count == 1 ? $0.unit.first : $0.unit.last } ?? nil
        return Contract.fill(Contract.shared.questions.lockedMore, ["count": summary.count, "unit": unit ?? ""])
    }

    var body: some View {
        Button(action: action) {
            InfoRow(title: copy?.locked ?? "", detail: countText) {
                LockTile()
            } trailing: {
                Badge(text: PassBadge.text, kind: .pass)
            }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}

/// The word on the navy pass badge. It is the first word of the pass name in the contract, in capitals.
enum PassBadge {
    static var text: String {
        (Contract.shared.pass.name.split(separator: " ").last.map(String.init) ?? "").uppercased()
    }
}
