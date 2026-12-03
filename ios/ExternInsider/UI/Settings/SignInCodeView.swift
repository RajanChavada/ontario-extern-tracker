import SwiftUI

/// Frame: sign-in-code. Signing in only brings a web purchase into the app. Buying in the app needs no account.
struct SignInCodeView: View {
    @Environment(AppModel.self) private var app
    let email: String?
    @State private var address = ""
    @State private var editing = false
    @State private var code = ""
    @State private var message: String?
    @State private var working = false
    @State private var sentAgain = false
    @FocusState private var codeFocused: Bool

    private let c = Copy.block("account")
    private var length: Int { Contract.shared.auth.codeLength }

    var body: some View {
        VStack(spacing: 0) {
            TopBar(title: c["signIn"], onBack: { app.router.pop() })
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(c["signInTitle"]).textStyle(.screenTitle).accessibilityAddTraits(.isHeader)
                    Text(c["signInBody"]).textStyle(.body)
                    emailBlock
                    FieldLabel(text: Contract.shared.auth.codeLabel.uppercased())
                    codeBoxes
                    if let message { Text(message).textStyle(.smallStrong) }
                    TextLink(title: c["newCode"], style: .small) { Task { await sendCode() } }
                    Text(c["signInNote"]).textStyle(.small).foregroundStyle(Theme.muted)
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 6) {
                PrimaryButton(title: c["signIn"]) { Task { await verify() } }
                    .disabled(working || code.count != length)
                    .opacity(code.count == length ? 1 : 0.5)
                Text(c["boughtInApp"]).textStyle(.tiny).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
            }
            .padding(.horizontal, Theme.pad).padding(.bottom, 8)
        }
        .screen("sign-in-code")
        .onAppear {
            address = email ?? ""
            editing = email == nil
        }
    }

    @ViewBuilder
    private var emailBlock: some View {
        if editing {
            EmailField(email: $address)
        } else {
            HStack {
                VStack(alignment: .leading, spacing: 0) {
                    Text(address).textStyle(.bodyStrong)
                    Text(c["codeSent"]).textStyle(.tiny).foregroundStyle(Theme.muted)
                }
                Spacer(minLength: 6)
                TextLink(title: c["change"], style: .small) { editing = true }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: Theme.minTap)
            .box()
        }
    }

    private var codeBoxes: some View {
        ZStack {
            HStack(spacing: 8) {
                ForEach(0..<length, id: \.self) { index in
                    let digit = index < code.count ? String(Array(code)[index]) : ""
                    Text(digit)
                        .textStyle(.sectionTitle)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(CardBackground(radius: Theme.radius.input, shadow: nil))
                }
            }
            .accessibilityHidden(true)
            TextField("", text: $code)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .focused($codeFocused)
                .foregroundStyle(.clear)
                .tint(.clear)
                .accessibilityLabel(Contract.shared.auth.codeLabel)
                .onChange(of: code) { _, new in code = String(new.filter(\.isNumber).prefix(length)) }
        }
        .contentShape(Rectangle())
        .onTapGesture { codeFocused = true }
    }

    private func sendCode() async {
        message = nil
        do { try await app.account.requestCode(email: address.trimmingCharacters(in: .whitespaces)); editing = false }
        catch { message = c["couldNotSend"] }
    }

    private func verify() async {
        working = true
        defer { working = false }
        message = nil
        let who = address.trimmingCharacters(in: .whitespaces)
        do {
            _ = try await app.account.verifyCode(email: who, code: code)
            if let transaction = app.pass.signedTransaction {
                do { _ = try await app.account.linkApplePurchase(transaction) }
                catch { message = Contract.shared.auth.alreadyLinked + " " + Contract.shared.auth.alreadyLinkedBody }
            }
            await app.refreshEntitlement()
            if message == nil { app.router.open([], in: .more) }
        } catch {
            message = c["wrongCode"]
        }
    }
}
