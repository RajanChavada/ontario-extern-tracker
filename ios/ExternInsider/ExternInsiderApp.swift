import SwiftUI

@main
struct ExternInsiderApp: App {
    @State private var app: AppModel

    init() {
        #if DEBUG
        _app = State(initialValue: DemoLaunch.makeModel() ?? AppModel(.live()))
        #else
        _app = State(initialValue: AppModel(.live()))
        #endif
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .preferredColorScheme(.light)
        }
    }
}
