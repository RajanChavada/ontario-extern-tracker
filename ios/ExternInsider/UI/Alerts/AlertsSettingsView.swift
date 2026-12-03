import SwiftUI

/// Frames: alerts-settings, alerts-settings-off (the student's own switch is off), alerts-settings-denied (iOS says no).
struct AlertsSettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var email = ""
    @State private var signingUp = false
    @State private var closingReminders = true
    @State private var productNews = false

    private let c = Copy.block("alerts")

    var frameID: String {
        if app.pushStatus == .denied { return "alerts-settings-denied" }
        return app.saved.pushWanted ? "alerts-settings" : "alerts-settings-off"
    }

    var body: some View {
        @Bindable var saved = app.saved
        let denied = app.pushStatus == .denied
        let off = !denied && !app.saved.pushWanted
        return ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                ScreenTitle(text: c["title"])
                SectionHeader(title: c["where"])
                RowGroup {
                    if denied {
                        InfoRow(title: c["push"], detail: c["pushDenied"]) {
                            Button { openIOSSettings() } label: { RowAction(title: c["openSettings"]).frame(minHeight: Theme.minTap) }
                        }
                    } else {
                        ToggleRow(title: c["push"], detail: off ? c["pushOff"] : c["pushOn"], isOn: $saved.pushWanted)
                    }
                    RowDivider()
                    Button { app.router.push(.addEmail) } label: {
                        InfoRow(title: c["email"], detail: c["emailDetail"]) { RowAction(title: c["addEmail"]) }
                    }
                    .buttonStyle(.plain)
                }

                if denied { Notice { Text(c["deniedNotice"]) }.padding(.top, 6) }
                if off {
                    Notice { Text(c["offNotice"]) }.padding(.top, 6)
                    emailCard
                } else {
                    timing
                    hospitals
                    savedPostings(denied: denied)
                }

                if !denied { productNewsBlock }
                footer
            }
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 16)
        }
        .screen(frameID)
    }

    private var timing: some View {
        VStack(alignment: .leading, spacing: 6) {
            SectionHeader(title: c["timing"])
            RowGroup {
                InfoRow(title: c["daily"], detail: c["dailyDetail"]) { Icon.check.image(size: 16, weight: .bold) }
                RowDivider()
                InfoRow(title: c["weekly"], detail: c["weeklyDetail"])
            }
        }
    }

    private var hospitals: some View {
        let all = app.feed.hospitals
        let shown = Array(all.prefix(4))
        return VStack(alignment: .leading, spacing: 6) {
            SectionHeader(title: c("hospitals", ["n": shown.count, "total": all.count]))
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(shown) { Chip(title: $0.shortName, isOn: true) {} }
                    if all.count > shown.count { Text(c("more", ["n": all.count - shown.count])).textStyle(.small).padding(.horizontal, 8) }
                }
            }
        }
    }

    private func savedPostings(denied: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            SectionHeader(title: c["saved"])
            RowGroup {
                ToggleRow(title: c["closing"], detail: denied ? c["closingDenied"] : c["closingDetail"], isOn: $closingReminders)
                RowDivider()
                InfoRow(title: c["changes"], detail: c["changesDetail"])
            }
        }
    }

    private var productNewsBlock: some View {
        VStack(alignment: .leading, spacing: 6) {
            SectionHeader(title: c["fromUs"])
            RowGroup { ToggleRow(title: c["news"], detail: c["newsDetail"], isOn: $productNews) }
        }
    }

    private var emailCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(c["getWeekly"]).textStyle(.smallStrong)
            HStack(spacing: 8) {
                EmailField(email: $email)
                Button(Contract.shared.email.buttons.app) { signUp() }
                    .buttonStyle(PrimaryButtonStyle(small: true))
                    .disabled(signingUp || !EmailField.looksValid(email))
            }
            SenderLine(privacyTitle: c["privacyLink"])
        }
        .padding(12)
        .card(tinted: true)
        .padding(.top, 6)
    }

    private var footer: some View {
        VStack(spacing: 2) {
            Text(c["privacyLink"] + " · " + c["deleteLink"])
            Text(c["notAffiliated"])
        }
        .textStyle(.tiny).foregroundStyle(Theme.muted)
        .frame(maxWidth: .infinity)
        .padding(.top, 12)
    }

    private func openIOSSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
    }

    private func signUp() {
        let address = email.trimmingCharacters(in: .whitespaces)
        signingUp = true
        Task {
            defer { signingUp = false }
            guard (try? await app.account.signup(email: address, surface: .alertsOff)) != nil else { return }
            app.router.push(.emailConfirm(email: address))
        }
    }
}
