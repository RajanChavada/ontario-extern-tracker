import SwiftUI

/// Frame: settings. The pass, restore, the practice sets and guide, alerts and the about links.
/// Sign in, the account and delete my account show only once web accounts are open (`auth.webAccountsOpen`).
struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var confirmsDelete = false
    @State private var showsHowMade = false

    private let c = Copy.block("account")
    private var pass: Contract.Pass { Contract.shared.pass }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                ScreenTitle(text: c["settingsTitle"])
                FrameKit.Lab(text: c["yourPass"])
                FrameKit.SetGroup {
                    passRow
                    Button { Task { await app.restorePass() } } label: {
                        FrameKit.SetRow(title: pass.buttons.restore, detail: c["restoreDetail"]) {
                            if app.restoring {
                                ProgressView().tint(Theme.navy).accessibilityLabel(Copy.block("pass")["restoring"])
                            } else {
                                FrameKit.Go(title: c["restoreAction"])
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    .disabled(app.restoring)
                    Button { app.router.push(.practiceSets) } label: {
                        FrameKit.SetRow(title: c["practiceRow"]) { FrameKit.Go(title: c["open"]) }
                    }
                    .buttonStyle(.plain)
                    Button { app.router.push(app.hasPass ? .guide : .pass(from: .settings)) } label: {
                        FrameKit.SetRow(title: c["guideRow"], divider: !app.hasPass && app.account.isAvailable) {
                            FrameKit.Go(title: c[app.hasPass ? "read" : "open"])
                        }
                    }
                    .buttonStyle(.plain)
                    if !app.hasPass, app.account.isAvailable {
                        Button { app.router.push(.signInCode(email: nil)) } label: {
                            FrameKit.SetRow(title: c["webQ"], detail: c["webA"], divider: false) { FrameKit.Go(title: c["signIn"]) }
                        }
                        .buttonStyle(.plain)
                    }
                }

                if app.account.isAvailable {
                FrameKit.Lab(text: c["account"])
                FrameKit.SetGroup {
                    if let email = app.accountEmail {
                        FrameKit.SetRow(title: email, divider: false) {
                            Icon.mail.image(size: 16)
                        } trailing: {
                            TextLink(title: c["signOut"], style: .small) { Task { await app.account.signOut(); await app.refreshEntitlement() } }
                        }
                    } else {
                        FrameKit.SetRow(title: c["notSignedIn"], detail: c["worksWithout"], divider: false) {
                            Icon.mail.image(size: 16)
                        } trailing: { EmptyView() }
                    }
                }
                }

                FrameKit.Lab(text: c["alerts"])
                FrameKit.SetGroup {
                    Button { app.router.push(.alerts) } label: {
                        FrameKit.SetRow(title: c["alertsRow"], divider: false) {
                            Icon.bell.image(size: 16)
                        } trailing: { FrameKit.Go(title: c["open"]) }
                    }
                    .buttonStyle(.plain)
                }

                FrameKit.Lab(text: c["about"])
                FrameKit.SetGroup {
                    Button { showsHowMade.toggle() } label: {
                        FrameKit.SetRow(title: c["howMade"], divider: !showsHowMade) { FrameKit.Go(title: c["read"]) }
                    }
                    .buttonStyle(.plain)
                    if showsHowMade {
                        Text(Contract.shared.questions.howMadeShort + " " + Contract.shared.questions.noAnswerKey)
                            .textStyle(.small).padding(.bottom, 8)
                        RowDivider()
                    }
                    Button { openSite("/privacy") } label: {
                        FrameKit.SetRow(title: c["privacy"]) { FrameKit.Go(title: c["read"]) }
                    }
                    .buttonStyle(.plain)
                    Button { if let url = URL(string: "mailto:\(Contract.shared.brand.contactEmail)") { openURL(url) } } label: {
                        FrameKit.SetRow(title: c["contact"], detail: Contract.shared.brand.contactEmail, divider: app.account.isAvailable) {
                            FrameKit.Go(title: c["emailAction"])
                        }
                    }
                    .buttonStyle(.plain)
                    if app.account.isAvailable {
                        Button { confirmsDelete = true } label: {
                            FrameKit.SetRow(title: c["delete"], divider: false) { FrameKit.Go(title: c["deleteAction"]) }
                        }
                        .buttonStyle(.plain)
                    }
                }

                VStack(spacing: 0) {
                    Text(pass.appleRefundLine)
                    Text(c["notAffiliated"])
                }
                .textStyle(.tiny).foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.top, 8)
            }
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 16)
        }
        .screen("settings")
        .confirmationDialog(c["deleteTitle"], isPresented: $confirmsDelete, titleVisibility: .visible) {
            Button(c["deleteAction"], role: .destructive) {
                Task { try? await app.account.deleteAccount(); await app.refreshEntitlement() }
            }
            Button(c["cancel"], role: .cancel) {}
        } message: {
            Text(Contract.shared.auth.deleteConfirm)
        }
    }

    /// No pass: the lock tile and "See the pass" (paywall entry point 4). A pass with no email: "Add email".
    /// A pass with an email: the PASS ACTIVE badge.
    @ViewBuilder
    private var passRow: some View {
        if !app.hasPass {
            Button { app.router.push(.pass(from: .settings)) } label: {
                FrameKit.SetRow(title: pass.name, detail: c["notActive"]) { LockTile() } trailing: { FrameKit.Go(title: pass.buttons.see) }
            }
            .buttonStyle(.plain)
        } else if app.account.isAvailable, app.accountEmail == nil {
            Button { app.router.push(.addEmail) } label: {
                FrameKit.SetRow(title: pass.name, detail: c["active"]) { FrameKit.Go(title: Copy.block("pass")["addEmail"]) }
            }
            .buttonStyle(.plain)
        } else {
            FrameKit.SetRow(title: pass.name, detail: c["active"]) { Badge(text: Copy.block("pass")["passActive"], kind: .pass) }
        }
    }

    private func openSite(_ path: String) {
        let site = Contract.shared.brand.site
        if let url = URL(string: (site.hasPrefix("http") ? site : "https://" + site) + path) { openURL(url) }
    }
}

/// Pieces of the frames' CSS that the settings, account and questions screens share.
/// Sizes are the CSS values. A bordered box adds `Theme.border` to its CSS padding, because the CSS border sits outside the padding.
enum FrameKit {
    /// `.lab`: the small upper-case label above a group, with an optional note or tag on the right. Margin 10 2 5.
    struct Lab<Trailing: View>: View {
        let text: String
        var top: CGFloat = 10
        var bottom: CGFloat = 5
        var inset: CGFloat = 2
        @ViewBuilder var trailing: Trailing

        var body: some View {
            HStack(spacing: 6) {
                FrameKit.labText(text)
                Spacer(minLength: 6)
                trailing
            }
            .padding(.horizontal, inset)
            .padding(.top, top)
            .padding(.bottom, bottom)
        }
    }

    /// The `.lab` type: 11.5 pt bold, upper case, 0.06 em apart, muted.
    static func labText(_ text: String) -> some View {
        Text(text.uppercased()).textStyle(.label).tracking(0.69).foregroundStyle(Theme.muted).accessibilityAddTraits(.isHeader)
    }

    /// `.set`: white rows inside a navy outline, padding 0 14.
    struct SetGroup<Content: View>: View {
        @ViewBuilder let content: Content

        var body: some View {
            VStack(spacing: 0) { content }
                .padding(.horizontal, 14 + Theme.border)
                .padding(.vertical, Theme.border)
                .background(CardBackground(radius: Theme.radius.box, shadow: nil))
        }
    }

    /// `.set > *`: at least 44 pt including its 1 pt bottom line, padding 5 0, a 14.5 pt title and a 12 pt detail at line height 1.25.
    /// `divider` is false on the last row of a group.
    struct SetRow<Leading: View, Trailing: View>: View {
        let title: String
        var detail: String?
        var divider = true
        @ViewBuilder var leading: Leading
        @ViewBuilder var trailing: Trailing

        var body: some View {
            VStack(spacing: 0) {
                HStack(spacing: 10) {
                    leading
                    VStack(alignment: .leading, spacing: 0) {
                        Text(title).textStyle(.row)
                        if let detail {
                            Text(detail).textStyle(.rowDetail, lineHeight: 1.25).foregroundStyle(Theme.muted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .multilineTextAlignment(.leading)
                    trailing
                }
                .padding(.vertical, 5)
                .frame(minHeight: divider ? Theme.minTap - 1 : Theme.minTap)
                if divider { RowDivider() }
            }
            .foregroundStyle(Theme.navy)
            .contentShape(Rectangle())
        }
    }

    /// `.go`: the underlined action word at the end of a row. 14 pt, and semibold like the row it sits in.
    struct Go: View {
        let title: String

        var body: some View {
            Text(title).font(.system(size: 14, weight: .semibold)).underline().foregroundStyle(Theme.ink)
        }
    }

    /// `.sticky`: the white bar pinned above the home indicator, with a 1.5 pt navy line on top. Padding 10 20 34;
    /// the 34 is the home indicator area.
    struct Sticky<Content: View>: View {
        @ViewBuilder let content: Content

        var body: some View {
            content
                .frame(maxWidth: .infinity)
                .padding(.horizontal, Theme.pad)
                .padding(.top, 10 + Theme.border)
                .background(Theme.white.ignoresSafeArea(edges: .bottom))
                .overlay(alignment: .top) { Rectangle().fill(Theme.navy).frame(height: Theme.border) }
        }
    }

    /// An `h1` of the account and questions screens: 26 pt, line height 1.15, with `marked` on the yellow highlight.
    static func markedTitle(_ text: String, marked: String) -> some View {
        var title = AttributedString(text)
        if let range = title.range(of: marked) { title[range].backgroundColor = Theme.yellow }
        return Text(title).tracking(-0.26).textStyle(.screenTitle, lineHeight: 1.15).accessibilityAddTraits(.isHeader)
    }

    /// `.notice`: white, navy outline, radius 14, padding 8 12, 12.5 pt.
    static func notice(_ text: Text) -> some View {
        text.textStyle(.small)
            .foregroundStyle(Theme.navy)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12 + Theme.border)
            .padding(.vertical, 8 + Theme.border)
            .background(CardBackground(radius: Theme.radius.notice, shadow: nil))
    }
}

extension FrameKit.Lab where Trailing == EmptyView {
    init(text: String, top: CGFloat = 10, bottom: CGFloat = 5, inset: CGFloat = 2) {
        self.init(text: text, top: top, bottom: bottom, inset: inset) { EmptyView() }
    }
}

extension FrameKit.SetRow where Leading == EmptyView {
    init(title: String, detail: String? = nil, divider: Bool = true, @ViewBuilder trailing: () -> Trailing) {
        self.init(title: title, detail: detail, divider: divider, leading: { EmptyView() }, trailing: trailing)
    }
}
