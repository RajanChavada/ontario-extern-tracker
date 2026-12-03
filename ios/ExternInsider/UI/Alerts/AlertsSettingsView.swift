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
                    RowDivider()
                    Button { app.router.push(.addEmail) } label: {
                        SetRow(title: c["email"], detail: c["emailDetail"]) { rowIcon(.mail) } trailing: { GoLink(title: c["addEmail"]) }
                    }
                    .buttonStyle(.plain)
                }

                if denied { Notice { Text(c["deniedNotice"]) }.padding(.top, 10) }
                if off {
                    Notice { Text(c["offNotice"]) }.padding(.top, 10)
                    emailCard
                } else {
                    // Denied: the push-only groups stay, dimmed, because the choices are kept.
                    VStack(alignment: .leading, spacing: 0) {
                        timing
                        hospitals
                        savedPostings(denied: denied)
                    }
                    .opacity(denied ? 0.5 : 1)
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

    private var timing: some View {
        VStack(alignment: .leading, spacing: 0) {
            FieldLabel(text: c["timing"])
            SetGroup {
                SetRow(title: c["daily"], detail: c["dailyDetail"], leading: { Radio(isOn: true) })
                    .accessibilityAddTraits(.isSelected)
                RowDivider()
                SetRow(title: c["weekly"], detail: c["weeklyDetail"], leading: { Radio(isOn: false) })
            }
        }
    }

    /// The first four hospitals show as chosen and the next one as not, as in the frame. Choosing is wired later.
    private var hospitals: some View {
        let all = app.feed.hospitals
        let chosen = all.prefix(4)
        let next = all.dropFirst(chosen.count).prefix(1)
        let more = all.count - chosen.count - next.count
        return VStack(alignment: .leading, spacing: 0) {
            FieldLabel(text: c("hospitals", ["n": chosen.count, "total": all.count]))
            WrapLayout(spacing: 6) {
                ForEach(chosen) { Chip(title: $0.shortName, isOn: true) {} }
                ForEach(next) { Chip(title: $0.shortName, isOn: false) {} }
                if more > 0 { Chip(title: c("more", ["n": more]), isOn: false) {} }
            }
        }
    }

    private func savedPostings(denied: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            FieldLabel(text: c["saved"])
            SetGroup {
                SetRow(title: c["closing"], detail: denied ? c["closingDenied"] : c["closingDetail"], trailing: {
                    SetSwitch(title: c["closing"], isOn: $closingReminders)
                })
                RowDivider()
                SetRow(title: c["changes"], detail: c["changesDetail"])
            }
        }
    }

    private var productNewsBlock: some View {
        VStack(alignment: .leading, spacing: 0) {
            FieldLabel(text: c["fromUs"])
            SetGroup {
                SetRow(title: c["news"], detail: c["newsDetail"], trailing: { SetSwitch(title: c["news"], isOn: $productNews) })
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

    /// Link look only for now: the privacy page and the delete-my-data step are wired later.
    private var footer: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                footerLink(c["privacyLink"])
                Text(" · ").textStyle(.body)
                footerLink(c["deleteLink"])
            }
            .padding(.top, 2)
            Text(c["notAffiliated"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                .padding(.top, -6)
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

/// The frames' radio dot: a 22 pt white circle with a navy ring, and a 12 pt navy dot when chosen.
private struct Radio: View {
    let isOn: Bool

    var body: some View {
        Circle().fill(Theme.white)
            .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
            .overlay { if isOn { Circle().fill(Theme.navy).frame(width: 12, height: 12) } }
            .frame(width: 22, height: 22)
            .accessibilityHidden(true)
    }
}

/// The underlined action at the end of a row, 14 pt semibold like the frames' `.go`.
private struct GoLink: View {
    let title: String

    var body: some View {
        Text(title).font(.system(size: 14, weight: .semibold)).underline().foregroundStyle(Theme.ink)
    }
}

/// Views laid out left to right, wrapping onto a new line when the next one does not fit, like the frames' `.wrapchips`.
private struct WrapLayout: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let frames = arrange(subviews, width: proposal.width ?? .infinity)
        return CGSize(width: proposal.width ?? frames.map(\.maxX).max() ?? 0, height: frames.map(\.maxY).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (subview, frame) in zip(subviews, arrange(subviews, width: bounds.width)) {
            subview.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
        }
    }

    private func arrange(_ subviews: Subviews, width: CGFloat) -> [CGRect] {
        var frames: [CGRect] = []
        var x: CGFloat = 0
        var y: CGFloat = 0
        var lineHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width {
                x = 0
                y += lineHeight
                lineHeight = 0
            }
            frames.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width + spacing
            lineHeight = max(lineHeight, size.height)
        }
        return frames
    }
}
