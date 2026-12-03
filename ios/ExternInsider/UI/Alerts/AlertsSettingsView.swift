import SwiftUI

/// Frames: alerts-settings, alerts-settings-off (the student's own switch is off), alerts-settings-denied (iOS says no).
struct AlertsSettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var email = ""
    @State private var signingUp = false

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
            VStack(alignment: .leading, spacing: 0) {
                ScreenTitle(text: c["title"])
                FieldLabel(text: c["where"])
                SetGroup {
                    if denied {
                        Button { openIOSSettings() } label: {
                            SetRow(title: c["push"], detail: c["pushDenied"]) { rowIcon(.bell) } trailing: { GoLink(title: c["openSettings"]) }
                        }
                        .buttonStyle(.plain)
                    } else {
                        SetRow(title: c["push"], detail: off ? c["pushOff"] : nil) { rowIcon(.bell) } trailing: {
                            SetSwitch(title: c["push"], isOn: $saved.pushWanted)
                        }
                    }
                    if app.emailSignupOpen {
                        RowDivider()
                        Button { app.router.push(.addEmail) } label: {
                            SetRow(title: c["email"], detail: c["emailDetail"]) { rowIcon(.mail) } trailing: { GoLink(title: c["addEmail"]) }
                        }
                        .buttonStyle(.plain)
                    }
                }

                if denied { Notice { Text(c["deniedNotice"]) }.padding(.top, 10) }
                if off {
                    Notice { Text(c["offNotice"]) }.padding(.top, 10)
                    if app.emailSignupOpen { emailCard }
                } else {
                    // Denied: the push-only groups stay, dimmed, because the choices are kept.
                    savedPostings(denied: denied).opacity(denied ? 0.5 : 1)
                }

                if !denied {
                    productNewsBlock
                    footer
                }
            }
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 16)
        }
        .screen(frameID)
    }

    private func rowIcon(_ icon: Icon) -> some View {
        icon.image(size: 16).foregroundStyle(Theme.navy)
    }

    private func savedPostings(denied: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            FieldLabel(text: c["saved"])
            SetGroup {
                SetRow(title: c["closing"], detail: denied ? c["closingDenied"] : c["closingDetail"], trailing: {
                    SetSwitch(title: c["closing"], isOn: Binding(
                        get: { app.saved.closingReminders },
                        set: { on in Task { await app.setClosingReminders(on) } }
                    ))
                })
            }
        }
    }

    private var productNewsBlock: some View {
        VStack(alignment: .leading, spacing: 0) {
            FieldLabel(text: c["fromUs"])
            SetGroup {
                SetRow(title: c["news"], detail: c["newsDetail"], trailing: { SetSwitch(title: c["news"], isOn: Binding(get: { app.saved.productNews }, set: { app.saved.productNews = $0 })) })
            }
        }
    }

    private var emailCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Icon.mail.image(size: 16)
                Text(c["getWeekly"]).textStyle(.bodyStrong)
            }
            HStack(spacing: 8) {
                EmailField(email: $email)
                Button(Contract.shared.email.buttons.app) { signUp() }
                    .buttonStyle(PrimaryButtonStyle(small: true))
                    .disabled(signingUp || !EmailField.looksValid(email))
            }
            .padding(.top, 6)
            SenderLine(privacyTitle: c["privacyLink"])
                .padding(.top, 6)
        }
        .padding(.vertical, 10 + Theme.border)
        .padding(.horizontal, 12 + Theme.border)
        .box()
        .padding(.top, 12)
    }

    /// Privacy opens the site's privacy page (shown only when this build has a site address). Delete opens Settings,
    /// where the delete step is.
    private var footer: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                if let privacy = AppConfig.current.siteURL?.appendingPathComponent("privacy") {
                    Button { openURL(privacy) } label: { footerLink(c["privacyLink"]) }
                        .buttonStyle(.plain).frame(minHeight: Theme.minTap).contentShape(Rectangle())
                    if app.account.isAvailable { Text(" · ").textStyle(.body) }
                }
                // The delete step lives with the account, so it shows only once web accounts are open.
                if app.account.isAvailable {
                    Button { app.router.push(.settings) } label: { footerLink(c["deleteLink"]) }
                        .buttonStyle(.plain).frame(minHeight: Theme.minTap).contentShape(Rectangle())
                }
            }
            .padding(.top, 2)
            // Tucked under the links when there are any, else clear of the box above.
            Text(c["notAffiliated"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                .padding(.top, AppConfig.current.siteURL != nil || app.account.isAvailable ? -6 : 14)
        }
        .frame(maxWidth: .infinity)
    }

    private func footerLink(_ title: String) -> some View {
        Text(title).textStyle(.link).underline().foregroundStyle(Theme.ink)
            .frame(minHeight: Theme.minTap)
            .padding(.horizontal, 8)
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

/// The frames' `.set` box. RowGroup strokes inside its edge, so the rows here sit inside the 1.5 pt border, as in CSS.
private struct SetGroup<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        RowGroup { VStack(spacing: 0) { content }.padding(Theme.border) }
    }
}

/// One `.set` row of the frames: title at 14.5 pt, detail at 12 pt with line height 1.25 right under it,
/// 5 pt above and below, at least 44 pt tall.
private struct SetRow<Leading: View, Trailing: View>: View {
    let title: String
    var detail: String?
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: 10) {
            leading
            VStack(alignment: .leading, spacing: 0) {
                Text(title).textStyle(.row).foregroundStyle(Theme.navy)
                if let detail {
                    Text(detail).textStyle(.rowDetail, lineHeight: 1.25).foregroundStyle(Theme.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .multilineTextAlignment(.leading)
            trailing
        }
        .padding(.vertical, 5)
        .frame(minHeight: Theme.minTap)
        .contentShape(Rectangle())
    }
}

extension SetRow where Leading == EmptyView {
    init(title: String, detail: String? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.init(title: title, detail: detail, leading: { EmptyView() }, trailing: trailing)
    }
}

extension SetRow where Trailing == EmptyView {
    init(title: String, detail: String? = nil, @ViewBuilder leading: () -> Leading) {
        self.init(title: title, detail: detail, leading: leading, trailing: { EmptyView() })
    }
}

extension SetRow where Leading == EmptyView, Trailing == EmptyView {
    init(title: String, detail: String? = nil) {
        self.init(title: title, detail: detail, leading: { EmptyView() }, trailing: { EmptyView() })
    }
}

/// The frames' switch inside a row. Its 44 pt tap area overhangs the row's padding, so the row is as tall as the 28 pt switch.
private struct SetSwitch: View {
    let title: String
    @Binding var isOn: Bool

    var body: some View {
        Toggle(isOn: $isOn) { Text(title) }
            .toggleStyle(SwitchStyle())
            .labelsHidden()
            .padding(.vertical, -8)
    }
}

/// The underlined action at the end of a row, 14 pt semibold like the frames' `.go`.
private struct GoLink: View {
    let title: String

    var body: some View {
        Text(title).font(.system(size: 14, weight: .semibold)).underline().foregroundStyle(Theme.ink)
    }
}
