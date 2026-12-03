import SwiftUI

/// Frame: sign-in-code. Signing in only brings a web purchase into the app. Buying in the app needs no account.
struct SignInCodeView: View {
    @Environment(AppModel.self) private var app
    let email: String?
    @State private var address = ""
    @State private var editing = false
    @State private var code = ""
    /// Debug frames only: the demo code, marked SAMPLE until it is changed.
    @State private var sampleCode: String?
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
                VStack(alignment: .leading, spacing: 0) {
                    FrameKit.markedTitle(c["signInTitle"], marked: "Sign in.")
                        .padding(.top, 12)
                        .padding(.bottom, 8)
                    Text(c["signInBody"]).textStyle(.lead).foregroundStyle(Theme.muted)
                        .padding(.bottom, 12)
                    emailBlock
                    FrameKit.Lab(text: Contract.shared.auth.codeLabel) {
                        if sampleCode != nil, code == sampleCode { SampleTag() }
                    }
                    codeBoxes
                    if let message { Text(message).textStyle(.smallStrong).padding(.top, 6) }
                    Button { Task { await sendCode() } } label: {
                        Text(c["newCode"]).font(.system(size: 14, weight: .semibold)).underline().foregroundStyle(Theme.ink)
                            .frame(minHeight: Theme.minTap)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    FrameKit.notice(Text(c["signInNote"]))
                }
                .padding(.horizontal, Theme.pad)
                .padding(.bottom, 16)
            }
            VStack(spacing: 0) {
                // Full colour like the frame; it stays disabled until all six digits are in.
                PrimaryButton(title: c["signIn"]) { Task { await verify() } }
                    .disabled(working || code.count != length)
                Text(c["boughtInApp"]).textStyle(.tiny).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                    .padding(.top, 10)
            }
            .padding(.horizontal, Theme.pad)
        }
        .screen("sign-in-code")
        .onAppear {
            address = email ?? ""
            editing = email == nil
            #if DEBUG
            if let sample = DemoLaunch.sampleCode {
                code = sample
                sampleCode = sample
            }
            #endif
        }
    }

    @ViewBuilder
    private var emailBlock: some View {
        if editing {
            EmailField(email: $address)
        } else {
            FrameKit.SetGroup {
                FrameKit.SetRow(title: address, detail: c["codeSent"], divider: false) {
                    Icon.mail.image(size: 16)
                } trailing: {
                    Button { editing = true } label: { FrameKit.Go(title: c["change"]) }.buttonStyle(.plain)
                }
            }
        }
    }

    private var codeBoxes: some View {
        ZStack {
            HStack(spacing: 8) {
                ForEach(0..<length, id: \.self) { index in
                    let digit = index < code.count ? String(Array(code)[index]) : ""
                    Text(digit)
                        .font(.system(size: 24, weight: .heavy))
                        .frame(maxWidth: .infinity)
                        .frame(height: 54)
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
