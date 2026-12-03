import SwiftUI

/// The small capsule labels on postings and questions.
struct Badge: View {
    enum Kind {
        /// White with a navy border: POSTED VACANCY, ADDED DEC 1, a question type.
        case plain
        /// Yellow: NEW.
        case new
        /// Closing soon: a red border and a red dot. The label stays navy, never red.
        case soon
        /// Dashed border: TALENT POOL.
        case pool
        /// Grey: CLOSED.
        case closed
        /// Navy with yellow text: PASS.
        case pass
    }

    let text: String
    var kind: Kind = .plain

    private var fill: Color {
        switch kind {
        case .new: Theme.yellow
        case .closed: Theme.disabled
        case .pass: Theme.navy
        case .plain, .soon, .pool: Theme.white
        }
    }

    private var textColor: Color {
        switch kind {
        case .closed: Theme.muted
        case .pass: Theme.yellow
        case .plain, .new, .soon, .pool: Theme.navy
        }
    }

    private var borderColor: Color {
        switch kind {
        case .soon: Theme.red
        case .closed: .clear
        case .plain, .new, .pool, .pass: Theme.navy
        }
    }

    var body: some View {
        HStack(spacing: 5) {
            if kind == .soon {
                Circle().fill(Theme.red).frame(width: 7, height: 7)
            }
            Text(text)
                .textStyle(.badge)
                .tracking(0.33)
                .foregroundStyle(textColor)
                .lineLimit(1)
        }
        // CSS: padding 0 8px outside a 1.5px border.
        .padding(.horizontal, 8 + Theme.border)
        .frame(minHeight: 22)
        .background(Capsule().fill(fill))
        .overlay(
            Capsule().strokeBorder(borderColor, style: StrokeStyle(lineWidth: Theme.border, dash: kind == .pool ? [3, 3] : []))
        )
        // Full size whenever it fits. In a row too narrow (large text sizes) the label shrinks instead of
        // pushing the screen wider than the phone.
        .fixedSize(horizontal: false, vertical: true)
        .minimumScaleFactor(0.5)
    }
}
