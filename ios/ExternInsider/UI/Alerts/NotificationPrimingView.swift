import SwiftUI

/// Frame: notification-priming. Shown once, after the first save. iOS asks only after the student taps the yellow button.
struct NotificationPrimingView: View {
    @Environment(AppModel.self) private var app
    let savedPostingID: String?
    @State private var email = ""
    @State private var signingUp = false

    private let c = Copy.block("priming")

    private var savedTitle: String? {
        savedPostingID.flatMap { app.feed.posting($0)?.title }.map { c("savedTitle", ["title": $0]) }
    }

    private var highlightedTitle: AttributedString {
        var title = AttributedString(c["title"])
        if let range = title.range(of: "when a new posting") { title[range].backgroundColor = Theme.yellow }
        return title
    }

    var body: some View {
        let open = app.feed.postings.filter { app.displayState($0)?.status == .open }
        let pools = open.filter { $0.type == .talentPool }.count
        // The frame is one column: the button and the email box sit at the bottom, the space above them grows.
        // Both halves keep their natural height, so the column never squeezes their text to fit the screen.
        return GeometryReader { proxy in
            ScrollView {
                VStack(spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) {
                        header
                        preview(open: open.count - pools, pools: pools)
                            .padding(.top, 8)
                        Text(highlightedTitle).textStyle(.screenTitle, lineHeight: 1.14).accessibilityAddTraits(.isHeader)
                            .padding(.top, 14)
                        Text(c("body", ["n": app.feed.hospitals.count])).textStyle(.lead).foregroundStyle(Theme.muted)
                            .padding(.top, 8)
                        VStack(alignment: .leading, spacing: 9) {
                            TickLine(text: c["b1"])
                            TickLine(text: c["b2"])
                        }
                        .padding(.top, 12)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 9)
                    VStack(spacing: 0) {
                        PrimaryButton(title: c["turnOn"], leading: .bell) {
                            Task { await app.requestPush(); app.router.pop() }
                        }
                        Text(c["next"]).textStyle(.tiny).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                            .padding(.top, 8)
                            .padding(.bottom, 10)
                        emailBlock
                        TextLink(title: c["notNow"]) { app.router.pop() }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.horizontal, Theme.pad)
                .frame(minHeight: proxy.size.height)
            }
        }
        .screen("notification-priming")
    }

    private var header: some View {
        HStack(spacing: 6) {
            IconButton(icon: .close, label: "Close") { app.router.pop() }
            Spacer(minLength: 8)
            if let savedTitle {
                Icon.bookmarkFilled.image(size: 16).foregroundStyle(Theme.navy)
                Text(savedTitle).textStyle(.small).foregroundStyle(Theme.muted).lineLimit(1)
            }
        }
        .frame(height: Theme.minTap)
    }

    private func preview(open: Int, pools: Int) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image("Logo").resizable().scaledToFit().frame(width: 38, height: 38).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(c["previewApp"]).textStyle(.badge).tracking(0.55)
                    Spacer(minLength: 8)
                    Text(c["previewTime"]).textStyle(.tiny, lineHeight: 1.4)
                }
                .foregroundStyle(Theme.muted)
                Text(c(open == 1 ? "onePosting" : "manyPostings", ["n": open]) + ", " + c(pools == 1 ? "onePool" : "manyPools", ["m": pools]))
                    .textStyle(.bodyStrong)
                Text(c["previewBody"]).textStyle(.small)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12 + Theme.border)
        .background(CardBackground(radius: 20))
        .accessibilityElement(children: .combine)
    }

    private var emailBlock: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Icon.mail.image(size: 16)
                Text(c["orEmail"]).textStyle(.bodyStrong)
            }
            HStack(spacing: 8) {
                EmailField(email: $email)
                Button(Contract.shared.email.buttons.app) { signUp() }
                    .buttonStyle(SecondaryButtonStyle(small: true))
                    .disabled(signingUp || !EmailField.looksValid(email))
            }
            .padding(.top, 6)
            SenderLine(privacyTitle: HomeCopy.shared.privacyPolicy)
                .padding(.top, 6)
        }
        .padding(.vertical, 10 + Theme.border)
        .padding(.horizontal, 12 + Theme.border)
        .box()
    }

    /// Pressing the button is the consent. Nothing is ticked for the student.
    private func signUp() {
        let address = email.trimmingCharacters(in: .whitespaces)
        signingUp = true
        Task {
            defer { signingUp = false }
            guard (try? await app.account.signup(email: address, surface: .priming)) != nil else { return }
            app.router.push(.emailConfirm(email: address))
        }
    }
}

/// One line of the frames' `.ticks` list: a navy check in a yellow circle, then the text.
struct TickLine: View {
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Icon.check.image(size: 13, weight: .bold)
                .frame(width: 22, height: 22)
                .background(Circle().fill(Theme.yellow))
                .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
                .padding(.top, 1)
            Text(text).textStyle(.lead)
        }
    }
}
