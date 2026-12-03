import SwiftUI

/// The white button with a navy border. `off` is the greyed look for an action that is not available.
struct SecondaryButtonStyle: ButtonStyle {
    var small = false
    var off = false

    func makeBody(configuration: Configuration) -> some View {
        let radius = small ? Theme.radius.buttonSmall : Theme.radius.button
        configuration.label
            .textStyle(small ? .buttonSmall : .button)
            .foregroundStyle(off ? Theme.muted : Theme.navy)
            .padding(.horizontal, 14)
            .frame(maxWidth: small ? nil : .infinity, minHeight: small ? Theme.minTap : 54)
            .background(RoundedRectangle(cornerRadius: radius).fill(off ? Theme.disabled : Theme.white))
            .overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(off ? Color.clear : Theme.navy, lineWidth: Theme.buttonBorder))
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct SecondaryButton: View {
    let title: String
    var small = false
    let action: () -> Void

    var body: some View {
        Button(title, action: action).buttonStyle(SecondaryButtonStyle(small: small))
    }
}
