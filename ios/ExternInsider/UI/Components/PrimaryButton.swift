import SwiftUI

/// The yellow button. One per screen.
struct PrimaryButtonStyle: ButtonStyle {
    /// The 44 pt size used inside cards. It has no shadow.
    var small = false
    /// Where the markup sets its own height, such as the 46 pt "Sign me up" beside the email box.
    var minHeight: CGFloat?

    func makeBody(configuration: Configuration) -> some View {
        let radius = small ? Theme.radius.buttonSmall : Theme.radius.button
        let shadow = small ? nil : Theme.primaryShadow
        let lift = configuration.isPressed ? (shadow?.y ?? 0) / 2 : 0
        configuration.label
            .textStyle(small ? .buttonSmall : .button)
            .foregroundStyle(Theme.navy)
            .padding(.horizontal, 14)
            .frame(maxWidth: small ? nil : .infinity, minHeight: minHeight ?? (small ? Theme.minTap : 54))
            .background {
                ZStack {
                    if let shadow {
                        RoundedRectangle(cornerRadius: radius).fill(Color(shadow.color)).offset(y: shadow.y - lift)
                    }
                    RoundedRectangle(cornerRadius: radius).fill(Theme.yellow)
                    RoundedRectangle(cornerRadius: radius).strokeBorder(Theme.navy, lineWidth: Theme.buttonBorder)
                }
            }
            .offset(y: lift)
    }
}

/// The screen's one yellow button, with an optional icon before or after the title.
struct PrimaryButton: View {
    let title: String
    var leading: Icon?
    var trailing: Icon?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                leading?.image()
                Text(title)
                trailing?.image()
            }
        }
        .buttonStyle(PrimaryButtonStyle())
    }
}
