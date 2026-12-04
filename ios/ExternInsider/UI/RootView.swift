import SwiftUI

/// The four tabs, each with its own navigation stack. The tab bar shows on a tab's first screen only.
struct RootView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let router = app.router
        VStack(spacing: 0) {
            ZStack {
                ForEach(AppTab.allCases, id: \.self) { tab in
                    if tab == router.tab {
                        NavigationStack(path: Binding(get: { router.path(tab) }, set: { router.setPath($0, for: tab) })) {
                            RouteView(route: tab.root)
                                .navigationDestination(for: Route.self) { RouteView(route: $0) }
                        }
                    }
                }
            }
            if router.isAtRoot {
                TabBar(selection: Binding(get: { router.tab }, set: { router.tab = $0 }))
            }
        }
        .background(Theme.paper.ignoresSafeArea())
        .tint(Theme.ink)
        .task { await app.start() }
        .purchaseFeedbackAlert()
    }
}

/// The one alert for Buy and Restore Purchases, wherever they were tapped (the pass screen or Settings).
private struct PurchaseFeedbackAlert: ViewModifier {
    @Environment(AppModel.self) private var app
    private let c = Copy.block("pass")

    func body(content: Content) -> some View {
        let feedback = app.purchaseFeedback
        content.alert(
            feedback.map { c[$0.titleKey] } ?? "",
            isPresented: Binding(get: { app.purchaseFeedback != nil }, set: { if !$0 { app.purchaseFeedback = nil } }),
            presenting: feedback
        ) { _ in
            Button(c["ok"], role: .cancel) { app.purchaseFeedback = nil }
        } message: { feedback in
            Text(feedback.message({ c[$0] }, webAccounts: app.account.isAvailable))
        }
    }
}

extension View {
    func purchaseFeedbackAlert() -> some View { modifier(PurchaseFeedbackAlert()) }
}

/// The one place a route becomes a view.
struct RouteView: View {
    let route: Route

    var body: some View {
        switch route {
        case .home: HomeView()
        case .saved: SavedTrackerView()
        case .alerts: AlertsSettingsView()
        case .settings: SettingsView()
        case .onboarding: OnboardingView()
        case .posting(let id): PostingDetailView(postingID: id)
        case .notificationPriming(let id): NotificationPrimingView(savedPostingID: id)
        case .emailConfirm(let email): EmailConfirmView(email: email)
        case .questions(let target, let startAtLocked): QuestionsView(target: target, startAtLocked: startAtLocked)
        case .practiceSet(let id): PracticeSetView(setID: id)
        case .practiceSets: PracticeSetsView()
        case .guide: GuideView()
        case .pass(let entry): PassView(entry: entry)
        case .purchaseSuccess: PurchaseSuccessView()
        case .addEmail: AddEmailView()
        case .signInCode(let email): SignInCodeView(email: email)
        }
    }
}
