import SwiftUI

/// The mock-up's switch. Off: grey track, white knob on the left. On: yellow track, navy knob on the right.
struct SwitchStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        let on = configuration.isOn
        Button {
            configuration.isOn.toggle()
        } label: {
            Capsule()
                .fill(on ? Theme.yellow : Theme.switchOffTrack)
                .overlay(Capsule().strokeBorder(on ? Theme.navy : Theme.switchOffBorder, lineWidth: Theme.border))
                .overlay(alignment: on ? .trailing : .leading) {
                    Circle()
                        .fill(on ? Theme.navy : Theme.white)
                        .overlay(Circle().strokeBorder(on ? Color.clear : Theme.switchOffBorder, lineWidth: Theme.border))
                        .frame(width: 20, height: 20)
                        .padding(.horizontal, 4)
                }
                .frame(width: 46, height: 28)
                .frame(minWidth: Theme.minTap, minHeight: Theme.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityRepresentation {
            Toggle(isOn: configuration.$isOn) { configuration.label }
        }
    }
}

/// A row with a title, an optional detail line and the switch.
struct ToggleRow: View {
    let title: String
    var detail: String?
    var icon: Icon?
    @Binding var isOn: Bool

    var body: some View {
        InfoRow(title: title, detail: detail) {
            if let icon { icon.image(size: 16).foregroundStyle(Theme.navy) }
        } trailing: {
            Toggle(isOn: $isOn) { Text(title) }
                .toggleStyle(SwitchStyle())
                .labelsHidden()
        }
    }
}
