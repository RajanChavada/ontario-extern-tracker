import SwiftUI

/// Frames: paywall, paywall-loading, paywall-unavailable, paywall-pending, paywall-restore-none, paywall-restore-success.
/// One screen driven by the pass state. The price is only the store's `displayPrice`, and Buy stays hidden until it loads.
/// Nothing here leads to a web payment: the only web link is "Sign in", for a pass bought elsewhere, shown only once web accounts are open.
struct PassView: View {
    @Environment(AppModel.self) private var app
    let entry: PassEntry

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
        PassPage {
            IconButton(icon: .back, label: "Back") { app.router.pop() }
            Spacer(minLength: 8)
            if app.hasPass {
                Badge(text: c["passActive"], kind: .pass)
            } else if app.account.isAvailable {
                Button { app.router.push(.signInCode(email: nil)) } label: {
                    Text(pass.buttons.signInWebBuyer).underline()
                        .passText(size: 13.5, weight: .semibold)
                        .foregroundStyle(Theme.ink)
                        .frame(minHeight: Theme.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        } content: {
            Text(pass.title).tracking(-0.26)
                .passText(size: 26, weight: .bold, design: .rounded, lineHeight: 1.15, relativeTo: .title)
                .accessibilityAddTraits(.isHeader)
                .padding(.top, 8)
                .padding(.bottom, 2)
            Text(app.hasPass ? pass.keepLine : pass.appSubhead).textStyle(.body).padding(.bottom, 10)
            if app.hasPass { restored } else { offer }
        } footer: {
            if app.hasPass { PassActiveActions(receipt: false) } else { offerFooter }
        }
        .screen(frameID)
    }

    // MARK: Not active

    @ViewBuilder
    private var offer: some View {
        switch app.passState {
        case .loading, .unknown: loadingBox
        case .unavailable: unavailableBox
        default: priceBox
        }

        if app.passState == .pending {
            noteBox(Text(leadBold(c["pendingNote"])).textStyle(.small)).padding(.top, 8)
        } else if app.lastRestore == RestoreOutcome.none {
            noteBox(Text(leadBold(c[app.account.isAvailable ? "restoreNone" : "restoreNoneApp"])).textStyle(.small)).padding(.top, 8)
        }

        PassBenefits().padding(.top, 10).padding(.bottom, 8)
        noteBox(VStack(alignment: .leading, spacing: 0) {
            Badge(text: pass.alwaysFreeBadge).padding(.bottom, 4)
            // iOS sets 12.5 pt text about 1% wider than the browser the frames were drawn in.
            // Without this the paragraph wraps to four lines instead of the frames' three.
            Text(pass.alwaysFree).tracking(-0.08).textStyle(.small)
        })

        // The frames show "what the pass can't do" only when no status message takes its place.
        if frameID == "paywall" {
            Text(Contract.bold(pass.cantDoLead) + AttributedString(" " + pass.cantDo))
                .textStyle(.tiny)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 7)
                .padding(.horizontal, 10)
                .background(RoundedRectangle(cornerRadius: 10).fill(Theme.navy.opacity(0.06)))
                .padding(.top, 8)
        }
    }

    private var offerFooter: some View {
        VStack(spacing: 0) {
            mainButton
            if app.restoring {
                BusyLine(text: c["restoring"]).frame(minHeight: Theme.minTap)
            } else {
                TextLink(title: pass.buttons.restore) { Task { await app.restorePass() } }
                    .disabled(app.buying)
            }
            Group {
                Text(pass.appPaymentLine + " " + pass.refundText)
                Text(pass.appleRefundLine).padding(.top, 4)
            }
            .textStyle(.tiny)
            .foregroundStyle(Theme.muted)
            .multilineTextAlignment(.center)
        }
    }

    @ViewBuilder
    private var mainButton: some View {
        switch app.passState {
        case .pending:
            Button(c["pendingButton"]) {}.buttonStyle(SecondaryButtonStyle(off: true)).disabled(true)
        case .loading, .unknown, .unavailable:
            EmptyView()
        default:
            if app.buying {
                // The App Store sheet (or its sign-in prompt) is up. One tap only, and the person sees it is working.
                Button {} label: { BusyLine(text: c["buying"]) }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(true)
            } else if app.pass.displayPrice != nil {
                PrimaryButton(title: pass.buttons.buyApp) {
                    Task {
                        if await app.buyPass(from: entry) == .purchased { app.router.push(.purchaseSuccess) }
                    }
                }
                .disabled(app.restoring)
            }
        }
    }

    /// The navy price card (`.price`). The amount is the store's string, never typed in.
    private var priceBox: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                Text(pass.priceLabel).textStyle(.small).foregroundStyle(Theme.white.opacity(0.78))
                Text(app.pass.displayPrice ?? "").tracking(-0.36)
                    .passText(size: 36, weight: .heavy, design: .rounded, lineHeight: 1.1, relativeTo: .largeTitle)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 0) {
                Text(pass.keepLine).passText(size: 14, weight: .bold)
                Text(pass.noEndLine).textStyle(.small).foregroundStyle(Theme.white.opacity(0.78))
            }
            .multilineTextAlignment(.trailing)
        }
        .foregroundStyle(Theme.white)
        .padding(.vertical, 12)
        .padding(.horizontal, 16)
        .background(RoundedRectangle(cornerRadius: Theme.radius.price).fill(Theme.navy))
    }

    private var loadingBox: some View {
        HStack(spacing: 12) {
            ProgressView().tint(Theme.navy).frame(width: 24, height: 24)
            VStack(alignment: .leading, spacing: 0) {
                Text(c["loadingTitle"]).textStyle(.bodyStrong)
                // A small line inside 15 pt text keeps the 21 pt line box of its parent.
                Text(c["loadingNote"]).textStyle(.small, lineHeight: 21 / 12.5).foregroundStyle(Theme.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16 + Theme.border)
        .box()
        .accessibilityElement(children: .combine)
    }

    private var unavailableBox: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(c["unavailableTitle"]).textStyle(.bodyStrong)
            Text(c["unavailableNote"]).textStyle(.small).foregroundStyle(Theme.muted).padding(.top, 2).padding(.bottom, 10)
            Button { Task { await app.pass.reload() } } label: {
                Text(c["tryAgain"]).frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButtonStyle(small: true))
        }
        .padding(.vertical, 12 + Theme.border)
        .padding(.horizontal, 16 + Theme.border)
        .box()
    }

    /// The white status box (`.notice`, `.afree`): 12.5 pt text, padding 8 12 inside the border.
    private func noteBox(_ content: some View) -> some View {
        content
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 8 + Theme.border)
            .padding(.horizontal, 12 + Theme.border)
            .background(CardBackground(radius: Theme.radius.notice, shadow: nil))
            .accessibilityElement(children: .combine)
    }

    /// The message with its first sentence in bold, as the frames set it.
    private func leadBold(_ text: String) -> AttributedString {
        guard let end = text.range(of: ". ") else { return AttributedString(text) }
        return Contract.bold(String(text[..<end.lowerBound]) + ".") + AttributedString(" " + text[end.upperBound...])
    }

    // MARK: Active

    @ViewBuilder
    private var restored: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(c["restoredTitle"]).tracking(-0.19).passText(size: 19, weight: .bold, design: .rounded, relativeTo: .title3)
            Text(c["restoredNote"]).textStyle(.small).padding(.top, 2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 12 + Theme.border)
        .padding(.horizontal, 16 + Theme.border)
        .card(tinted: true)
        .accessibilityElement(children: .combine)
        FieldLabel(text: c["nowOpen"])
        PassBenefits()
    }
}

/// A spinner and a short line, for Buy and Restore Purchases while the App Store answers.
struct BusyLine: View {
    let text: String

    var body: some View {
        HStack(spacing: 8) {
            ProgressView().tint(Theme.navy)
            Text(text)
        }
        .accessibilityElement(children: .combine)
    }
}

/// The pass screens' column: a 44 pt top row, the page, and the actions held at the bottom of the screen
/// while the page is short (the frames' `.grow` spacer). At large text sizes everything scrolls.
struct PassPage<Header: View, Content: View, Footer: View>: View {
    @ViewBuilder var header: Header
    @ViewBuilder var content: Content
    @ViewBuilder var footer: Footer

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) { header }
                .frame(minHeight: Theme.minTap)
                .padding(.horizontal, Theme.pad)
            GeometryReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        // The page and the actions take their full height first. Without this the spacer
                        // shares the space and the fine print is cut to one line.
                        VStack(alignment: .leading, spacing: 0) { content }.layoutPriority(1)
                        Spacer(minLength: 16)
                        VStack(spacing: 0) { footer }.layoutPriority(1)
                    }
                    .frame(maxWidth: .infinity, minHeight: proxy.size.height, alignment: .top)
                    .padding(.horizontal, Theme.pad)
                }
                .scrollBounceBehavior(.basedOnSize)
            }
        }
    }
}

/// The benefits with yellow ticks, in a white card (the frames' `.ticks`).
struct PassBenefits: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            ForEach(Contract.shared.pass.benefits, id: \.self) { line in
                HStack(alignment: .top, spacing: 10) {
                    Icon.check.image(size: 13, weight: .bold)
                        .frame(width: 22, height: 22)
                        .background(Circle().fill(Theme.yellow))
                        .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
                        .padding(.top, 1)
                    Text(line).textStyle(.lead)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // CSS padding 12 14 3, plus the last row's 9 pt margin, each inside the 1.5 pt border.
        .padding(EdgeInsets(top: 12 + Theme.border, leading: 14 + Theme.border, bottom: 12 + Theme.border, trailing: 14 + Theme.border))
        .card()
        .accessibilityElement(children: .combine)
    }
}

/// The bottom of a screen with the pass on: open the practice sets, go home, and Apple's refund line.
struct PassActiveActions: View {
    @Environment(AppModel.self) private var app
    let receipt: Bool

    private let c = Copy.block("pass")

    var body: some View {
        VStack(spacing: 0) {
            PrimaryButton(title: Contract.shared.pass.buttons.openQuestions) { app.router.open([.practiceSets], in: .openings) }
            TextLink(title: c["goHome"]) { app.router.open([], in: .openings) }
            Text((receipt ? c["receiptLine"] + " " : "") + Contract.shared.pass.appleRefundLine)
                .textStyle(.tiny)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
        }
    }
}

private struct PassFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    let weight: Font.Weight
    let design: Font.Design
    let lineHeight: CGFloat

    init(size: CGFloat, weight: Font.Weight, design: Font.Design, lineHeight: CGFloat, relativeTo: Font.TextStyle) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: relativeTo)
        self.weight = weight
        self.design = design
        self.lineHeight = lineHeight
    }

    func body(content: Content) -> some View {
        // Negative when the CSS line box is tighter than the font's own, as for the 36 pt price at 1.1.
        let extra = size * lineHeight - UIFont.systemFont(ofSize: size).lineHeight
        content
            .font(.system(size: size, weight: weight, design: design))
            .lineSpacing(max(0, extra))
            .padding(.vertical, extra / 2)
    }
}

extension View {
    /// A text size only the pass screens use (the price, the pass card titles, the sign-in link).
    /// Scales with Dynamic Type and sits in the CSS line box, like `textStyle`.
    func passText(size: CGFloat, weight: Font.Weight, design: Font.Design = .default, lineHeight: CGFloat = 1.4,
                  relativeTo: Font.TextStyle = .body) -> some View {
        modifier(PassFont(size: size, weight: weight, design: design, lineHeight: lineHeight, relativeTo: relativeTo))
    }
}
