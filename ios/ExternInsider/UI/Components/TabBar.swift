import SwiftUI

/// The names under the four tabs, from "app.tabs" in the contract.
nonisolated struct TabsCopy: Decodable, Sendable {
    let openings, saved, alerts, more: String

    static let shared = Contract.appCopy(TabsCopy.self, "tabs")
}

/// The app's tab bar: white, a navy line on top, and a yellow pill behind the selected icon.
struct TabBar: View {
    @Binding var selection: AppTab

    private func title(_ tab: AppTab) -> String {
        switch tab {
        case .openings: TabsCopy.shared.openings
        case .saved: TabsCopy.shared.saved
        case .alerts: TabsCopy.shared.alerts
        case .more: TabsCopy.shared.more
        }
    }

    private func icon(_ tab: AppTab) -> Icon {
        switch tab {
        case .openings: .list
        case .saved: .bookmark
        case .alerts: .bell
        case .more: .dots
        }
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(AppTab.allCases, id: \.self) { tab in
                let isOn = tab == selection
                Button {
                    selection = tab
                } label: {
                    VStack(spacing: 3) {
                        icon(tab).image()
                            .frame(width: 46, height: 28)
                            .background {
                                if isOn {
                                    RoundedRectangle(cornerRadius: 10).fill(Theme.yellow)
                                    RoundedRectangle(cornerRadius: 10).strokeBorder(Theme.navy, lineWidth: Theme.border)
                                }
                            }
                        Text(title(tab)).textStyle(.tab).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .foregroundStyle(isOn ? Theme.navy : Theme.muted)
                    .frame(maxWidth: .infinity, minHeight: Theme.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isOn ? .isSelected : [])
                .accessibilityIdentifier("tab-" + tab.rawValue)
                // Like the system tab bar: the labels stop growing at the largest standard size, and a long
                // press shows the large content viewer.
                .accessibilityShowsLargeContentViewer()
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .padding(.horizontal, 12)
        .padding(.top, 8)
        // The frames draw an 83 pt bar that includes the 34 pt home-indicator area, so the labels run
        // about 5 pt into it and the bar's top line sits 49 pt above the safe area.
        .padding(.bottom, -5)
        .background(Theme.white.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) {
            Rectangle().fill(Theme.navy).frame(height: Theme.border)
        }
    }
}
