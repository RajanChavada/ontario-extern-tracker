import SwiftUI

/// The white card with a navy border and a hard shadow under it.
/// `tinted` is the pale yellow fill of the email signup card and the pass card.
struct CardBackground: View {
    var fill: Color = Theme.white
    var radius: Double = Theme.radius.card
    var shadow: HardShadow? = Theme.cardShadow
    var borderColor: Color = Theme.navy

    var body: some View {
        ZStack {
            if let shadow {
                RoundedRectangle(cornerRadius: radius).fill(Color(shadow.color)).offset(y: shadow.y)
            }
            RoundedRectangle(cornerRadius: radius).fill(fill)
            RoundedRectangle(cornerRadius: radius).strokeBorder(borderColor, lineWidth: Theme.border)
        }
    }
}

extension View {
    /// Card: white (or tinted) fill, navy border, hard shadow.
    func card(tinted: Bool = false) -> some View {
        background(CardBackground(fill: tinted ? Theme.tint : Theme.white))
    }

    /// Box: the flat paper-coloured container with a navy border and no shadow.
    func box(fill: Color = Theme.paper) -> some View {
        background(CardBackground(fill: fill, radius: Theme.radius.box, shadow: nil))
    }
}
