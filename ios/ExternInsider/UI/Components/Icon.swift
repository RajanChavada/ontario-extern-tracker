import SwiftUI

/// The icons of the mock-up's sprite, drawn with the closest SF Symbols.
/// Swap a symbol here and every screen follows.
enum Icon: String {
    case bell
    case bookmark
    case bookmarkFilled = "bookmark.fill"
    case back = "chevron.left"
    case external = "arrow.up.right"
    case check = "checkmark"
    case lock
    case mail = "envelope"
    case calendar
    case list = "list.bullet"
    case close = "xmark"
    case dots = "ellipsis"
    case share = "square.and.arrow.up"
    case document = "doc.text"
    case chat = "bubble.left"

    /// 22 pt is the sprite's normal size, 16 pt its small size.
    func image(size: CGFloat = 22, weight: Font.Weight = .medium) -> some View {
        Image(systemName: rawValue)
            .font(.system(size: size * 0.8, weight: weight))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// The round 44 pt icon button of the top bars.
struct IconButton: View {
    let icon: Icon
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            icon.image()
                .foregroundStyle(Theme.navy)
                .frame(width: Theme.minTap, height: Theme.minTap)
                .background(Circle().fill(Theme.white))
                .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}
