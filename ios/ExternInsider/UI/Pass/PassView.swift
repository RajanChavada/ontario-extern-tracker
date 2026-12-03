import SwiftUI

/// Frames: paywall, paywall-loading, paywall-unavailable, paywall-pending, paywall-restore-none, paywall-restore-success.
/// One screen driven by the pass state. The price is only the store's `displayPrice`, and Buy stays hidden until it loads.
/// Nothing here leads to a web payment: the only web link is "Sign in", for a pass bought elsewhere.
struct PassView: View {
    @Environment(AppModel.self) private var app
    let entry: PassEntry
    @State private var busy = false

    private let c = Copy.block("pass")
    private var pass: Contract.Pass { Contract.shared.pass }

    var frameID: String {
        switch app.passState {
        case .loading, .unknown: "paywall-loading"
        case .unavailable: "paywall-unavailable"
        case .pending: "paywall-pending"
        case .active: "paywall-restore-success"
        case .notPurchased, .refunded: app.lastRestore == RestoreOutcome.none ? "paywall-restore-none" : "paywall"
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            TopBar(onBack: { app.router.pop() }) {
                if !app.hasPass {
                    TextLink(title: pass.buttons.signInWebBuyer, style: .small) { app.router.push(.signInCode(email: nil)) }
                }
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if app.hasPass { active } else { offer }
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 24)
            }
            if !app.hasPass { footer }
        }
        .screen(frameID)
    }

    private var footer: some View {
        VStack(spacing: 2) {
            mainButton
            TextLink(title: pass.buttons.restore, style: .bodyStrong) { Task { await app.restorePass() } }
            fineprint
        }
        .padding(.horizontal, Theme.pad)
        .padding(.bottom, 8)
    }

    // MARK: Not active

    @ViewBuilder
    private var offer: some View {
        Text(pass.title).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
        Text(pass.appSubhead).textStyle(.lead)

        switch app.passState {
        case .loading, .unknown:
            Notice {
                VStack(alignment: .leading, spacing: 2) {
                    HStack { ProgressView(); Text(c["loadingTitle"]).textStyle(.smallStrong) }
                    Text(c["loadingNote"])
                }
            }
        case .unavailable:
            Notice {
                VStack(alignment: .leading, spacing: 2) {
                    Text(c["unavailableTitle"]).textStyle(.smallStrong)
                    Text(c["unavailableNote"])
                }
            }
        default:
            priceBox
        }

        if app.passState == .pending { Notice { Text(c["pendingNote"]) } }
        if app.lastRestore == RestoreOutcome.none, app.passState != .pending { Notice { Text(c["restoreNone"]) } }

        benefits
        alwaysFree
        Text(Contract.bold(pass.cantDoLead) + AttributedString(" " + pass.cantDo))
            .textStyle(.small)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(RoundedRectangle(cornerRadius: Theme.radius.notice).fill(Theme.line.opacity(0.5)))
    }

    @ViewBuilder
    private var mainButton: some View {
        switch app.passState {
        case .unavailable:
            PrimaryButton(title: c["tryAgain"]) { Task { await app.pass.reload() } }
        case .pending:
            Button(c["pendingButton"]) {}.buttonStyle(PrimaryButtonStyle()).disabled(true).opacity(0.6)
        case .loading, .unknown:
            EmptyView()
        default:
            if app.pass.displayPrice != nil {
                PrimaryButton(title: pass.buttons.buyApp) {
                    guard !busy else { return }
                    busy = true
                    Task {
                        defer { busy = false }
                        if await app.buyPass(from: entry) == .purchased { app.router.push(.purchaseSuccess) }
                    }
                }
            }
        }
    }

    private var priceBox: some View {
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 2) {
                Text(pass.priceLabel).textStyle(.label).foregroundStyle(Theme.white.opacity(0.8))
                Text(app.pass.displayPrice ?? "").textStyle(.screenTitle)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                Text(pass.keepLine).textStyle(.smallStrong)
                Text(pass.noEndLine).textStyle(.small).foregroundStyle(Theme.white.opacity(0.8))
            }
            .multilineTextAlignment(.trailing)
        }
        .foregroundStyle(Theme.white)
        .padding(16)
        .background(RoundedRectangle(cornerRadius: Theme.radius.price).fill(Theme.navy))
    }

    private var benefits: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(pass.benefits, id: \.self) { line in
                HStack(spacing: 12) {
                    Icon.check.image(size: 13, weight: .bold)
                        .frame(width: 28, height: 28)
                        .background(Circle().fill(Theme.yellow))
                        .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
                    Text(line).textStyle(.body)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .card()
        .accessibilityElement(children: .combine)
    }

    private var alwaysFree: some View {
        VStack(alignment: .leading, spacing: 6) {
            Badge(text: pass.alwaysFreeBadge, kind: .new)
            Text(pass.alwaysFree).textStyle(.small)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .box()
    }

    private var fineprint: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(pass.appPaymentLine + " " + pass.refundText)
            Text(pass.appleRefundLine)
        }
        .textStyle(.tiny)
        .foregroundStyle(Theme.muted)
        .multilineTextAlignment(.center)
    }

    // MARK: Active

    @ViewBuilder
    private var active: some View {
        PassActiveBody(
            title: c["restoredTitle"], subtitle: pass.title, note: c["restoredNote"], keep: pass.keepLine,
            showsWebCard: false, receipt: false
        )
    }
}

/// What a student sees once the pass is on: used by the restore result and by the purchase success screen.
struct PassActiveBody: View {
    @Environment(AppModel.self) private var app
    let title: String
    var subtitle: String?
    let note: String
    let keep: String
    let showsWebCard: Bool
    let receipt: Bool

    private let c = Copy.block("pass")
    private var pass: Contract.Pass { Contract.shared.pass }

    var body: some View {
        Badge(text: c["passActive"], kind: .pass)
        Text(title).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
        if let subtitle { Text(subtitle).textStyle(.bodyStrong) }
        Text(note).textStyle(.lead)
        Text(keep).textStyle(.small)

        VStack(alignment: .leading, spacing: 6) {
            Text(c["nowOpen"]).textStyle(.label).foregroundStyle(Theme.muted)
            ForEach(pass.benefits, id: \.self) { line in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Icon.check.image(size: 14, weight: .bold)
                    Text(line).textStyle(.body)
                }
            }
        }
        .accessibilityElement(children: .combine)

        if showsWebCard {
            VStack(alignment: .leading, spacing: 4) {
                Text(c["webTitle"]).textStyle(.smallStrong)
                Text(c["webBody"]).textStyle(.small)
                TextLink(title: c["addEmail"], style: .small) { app.router.push(.addEmail) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .box()
        }

        VStack(spacing: 8) {
            PrimaryButton(title: pass.buttons.openQuestions) { openQuestions() }
            SecondaryButton(title: c["goHome"]) { app.router.open([], in: .openings) }
        }
        .padding(.top, 4)
        Text((receipt ? c["receiptLine"] + " " : "") + pass.appleRefundLine)
            .textStyle(.tiny).foregroundStyle(Theme.muted)
    }

    private func openQuestions() {
        guard let set = app.publicSets.first else { return app.router.open([], in: .openings) }
        let target: QuestionsTarget = set.info.scope == .hospital ? .hospital(id: set.info.hospitalId) : .posting(id: set.info.postingId ?? "")
        app.router.open([.questions(target, startAtLocked: false)], in: .openings)
    }
}
