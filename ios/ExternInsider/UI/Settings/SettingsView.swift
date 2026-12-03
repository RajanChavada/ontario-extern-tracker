import SwiftUI

/// Frame: settings. The pass, restore, sign in, alerts, the about links and delete my account.
struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var confirmsDelete = false
    @State private var showsHowMade = false

    private let c = Copy.block("account")
    private var pass: Contract.Pass { Contract.shared.pass }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                ScreenTitle(text: c["settingsTitle"])
                SectionHeader(title: c["yourPass"])
                RowGroup {
                    InfoRow(title: pass.name, detail: app.hasPass ? c["active"] : c["notActive"]) {
                        Badge(text: app.hasPass ? Copy.block("pass")["passActive"] : PassBadge.text, kind: .pass)
                    }
                    RowDivider()
                    Button { Task { await app.restorePass() } } label: {
                        InfoRow(title: pass.buttons.restore, detail: c["restoreDetail"]) { RowAction(title: c["restoreAction"]) }
                    }
                    .buttonStyle(.plain)
                    if !app.hasPass {
                        RowDivider()
                        Button { app.router.push(.signInCode(email: nil)) } label: {
                            InfoRow(title: c["webQ"], detail: c["webA"]) { RowAction(title: c["signIn"]) }
                        }
                        .buttonStyle(.plain)
                    }
                }
                if !app.hasPass {
                    PrimaryButton(title: pass.buttons.see) { app.router.push(.pass(from: .settings)) }.padding(.top, 6)
                }

                SectionHeader(title: c["account"])
                RowGroup {
                    if let email = app.accountEmail {
                        InfoRow(title: email) {
                            TextLink(title: c["signOut"], style: .small) { Task { await app.account.signOut(); await app.refreshEntitlement() } }
                        }
                    } else {
                        InfoRow(title: c["notSignedIn"], detail: c["worksWithout"])
                    }
                }

                SectionHeader(title: c["alerts"])
                RowGroup {
                    Button { app.router.push(.alerts) } label: {
                        InfoRow(title: c["alertsRow"]) { RowAction(title: c["open"]) }
                    }
                    .buttonStyle(.plain)
                }

                SectionHeader(title: c["about"])
                RowGroup {
                    Button { showsHowMade.toggle() } label: {
                        InfoRow(title: c["howMade"]) { RowAction(title: c["read"]) }
                    }
                    .buttonStyle(.plain)
                    if showsHowMade {
                        Text(Contract.shared.questions.howMadeShort + " " + Contract.shared.questions.noAnswerKey)
                            .textStyle(.small).padding(.bottom, 8)
                    }
                    RowDivider()
                    Button { openSite("/privacy") } label: {
                        InfoRow(title: c["privacy"]) { RowAction(title: c["read"]) }
                    }
                    .buttonStyle(.plain)
                    RowDivider()
                    Button { if let url = URL(string: "mailto:\(Contract.shared.brand.contactEmail)") { openURL(url) } } label: {
                        InfoRow(title: c["contact"], detail: Contract.shared.brand.contactEmail) { RowAction(title: c["emailAction"]) }
                    }
                    .buttonStyle(.plain)
                    RowDivider()
                    Button { confirmsDelete = true } label: {
                        InfoRow(title: c["delete"]) { RowAction(title: c["deleteAction"]) }
                    }
                    .buttonStyle(.plain)
                }

                VStack(spacing: 4) {
                    Text(pass.appleRefundLine)
                    Text(c["notAffiliated"])
                }
                .textStyle(.tiny).foregroundStyle(Theme.muted)
                .frame(maxWidth: .infinity)
                .padding(.top, 10)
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

    private func openSite(_ path: String) {
        let site = Contract.shared.brand.site
        if let url = URL(string: (site.hasPrefix("http") ? site : "https://" + site) + path) { openURL(url) }
    }
}
